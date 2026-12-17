# Deployment Comparison & Rollback Guide

- **Owner:** Student 4 — Biller Integration & DevOps
- **Scope:** Local Docker Compose deployment (current) vs. Cloud Virtual Machine vs. Managed Container Service, plus rollback procedure for `main`.

---

## 1. Deployment Comparison (One-Page Summary)

| Dimension | Option A: Local Docker Compose (Chosen for PayLink) | Option B: Single Cloud VM (e.g., AWS EC2 / DigitalOcean Droplet) | Option C: Managed Container Service (e.g., AWS ECS Fargate / Cloud Run) |
| :--- | :--- | :--- | :--- |
| **Architecture** | `docker compose up -d --build` on team laptop / self-hosted runner running `app`, `db` (Postgres 17), `rabbitmq`, and 3 `mock-billers`. | Docker Compose or systemd running on one rented Linux VM with managed or local Postgres + RabbitMQ. | Serverless/managed container tasks behind a Load Balancer, paired with Managed RDS (Postgres) and Amazon MQ / CloudAMQP. |
| **Cost** | **\$0/month** (uses existing team hardware). Ideal for university deliverables, local CI/CD, and offline demos. | **~\$20–\$50/month** (fixed VM + storage, whether traffic is high or zero). | **~\$60–\$150+/month** (per-vCPU/RAM container billing + managed DB + managed broker + load balancer). |
| **Scaling** | **Single-node only**; vertical scaling capped by host RAM/CPU. No multi-host failover. | **Manual vertical scaling** (resize VM) or manual horizontal setup with Nginx; downtime during resize unless paired with a second VM. | **Automatic horizontal scaling** based on CPU/memory/queue depth; zero-downtime rolling or blue-green deployments. |
| **Operational Risk** | **High availability risk:** depends on laptop uptime/power/network; local volume loss if `docker compose down -v` is run accidentally. | **Medium risk:** single point of failure (one VM); requires manual OS patching, TLS renewal, and backup scripts. | **Low infrastructure risk:** automated health replacement, multi-AZ DB backups, and managed TLS; higher configuration complexity. |

**Why Local Docker Compose fits Phase 2:** It satisfies zero-cost local CI/CD on `main`, runs all 6 services (`app`, `db`, `rabbitmq`, `electroco`, `aquaco`, `topupnet`) reproducibly with health checks, and keeps the migration path to Cloud VM or Managed Containers clean because all configuration is already externalized via environment variables and Dockerfiles.

---

## 2. Deployment Health Check

After deploying on `main`:

```bash
docker compose up -d --build
docker compose ps
curl --fail --silent http://localhost:3000/health
```

Expected healthy services:
- `paylink-db` (`pg_isready -U paylink -d paylink`)
- `paylink-rabbitmq` (`rabbitmq-diagnostics -q ping`)
- `paylink-electroco`, `paylink-aquaco`, `paylink-topupnet` (`/health`)
- `paylink-api` (`http://localhost:3000/health`)

---

## 3. Rollback Instructions

If a deployment on `main` fails the `/health` check or introduces a regression:

1. **Identify the last known good commit or image tag:**
   ```bash
   git log -n 5 --oneline
   ```
2. **Check out the previous stable commit (do NOT use `docker compose down -v` so PostgreSQL data is preserved):**
   ```bash
   git checkout <last-good-commit-sha>
   docker compose up -d --build
   ```
3. **If a Prisma migration caused the issue:** restore the pre-deploy database snapshot or run a compensating SQL rollback before restarting `app`, because `app` runs `prisma migrate deploy` on startup.
4. **Verify rollback health:**
   ```bash
   curl --fail --silent http://localhost:3000/health
   docker compose ps
   ```
5. **Revert the faulty commit on `main` via PR** so GitHub `main` and the local deployment stay synchronized.
