# PayLink Deployment Comparison

**Academic one-page summary | 18 December 2026**  
**Status:** Local deployment is implemented in the repository; AWS architectures below are proposals, not existing deployments.

## Evidence base and actual local architecture

The inspected repository defines six Compose services: 'app', PostgreSQL 17, RabbitMQ 3-management, and three mock billers ('electroco', 'aquaco', 'topupnet'). The API publishes port 3000; the biller mocks publish 4001–4003; RabbitMQ publishes 5672 and management 15672; PostgreSQL publishes 5432. 'app' waits for database/RabbitMQ health, runs 'npx prisma migrate deploy', then starts 'npm start'. PostgreSQL uses the named 'postgres_data' volume. All services have restart policies; the API, database, mock billers and broker define health checks. The API health endpoint is 'GET /health'.

The current Compose file contains demo credentials ('paylink'/'paylink') and service URLs. '.env' is ignored and '.env.example' documents database settings, but Compose does not yet use a secret manager. The application checks PostgreSQL connectivity during startup and closes Prisma on shutdown. CI runs Prisma generation/validation, migrations, tests, build, Compose validation, image builds and a '/health' smoke check. The referenced 'scripts/perf/payment-load.mjs' is **absent from the checked-out workspace**, so no performance-harness result is claimed.

~~~mermaid
flowchart LR
  User[Client] --> App[PayLink app :3000]
  App --> DB[(PostgreSQL 17\npostgres_data)]
  App --> MQ[RabbitMQ :5672]
  App --> E[ElectroCo mock :4001]
  App --> A[AquaCo mock :4002]
  App --> T[TopUpNet mock :4003]
~~~
*Figure 1. Actual local Compose topology. Cloud components in the options below are proposed additions or replacements.*

## Comparison

| Criterion | Local Docker Compose | Cloud VM — EC2 | Managed containers — ECS Fargate |
|---|---|---|---|
| **Architecture** | Six containers on one developer/CI host; named PostgreSQL volume; mock billers and RabbitMQ. **Implemented.** | One Linux EC2 host running Compose initially; EBS for data; reverse proxy/HTTPS and restricted security group. **Proposed.** | ECS tasks behind ALB; RDS PostgreSQL; Amazon MQ/RabbitMQ-compatible broker; CloudWatch and Secrets Manager. **Proposed.** |
| **Cost** | **$0 incremental cloud cost**; hardware, power and internet excluded. | **~$20–$45/month estimate** for small ARM VM + 30–50 GB gp3 EBS, before transfer/backups/monitoring; verify in AWS calculator. | **~$75–$160/month estimate** for one small Fargate task, ALB, single-AZ small RDS, small managed broker and one/few secrets; excludes NAT, transfer, backups, taxes and support. Verify in AWS calculator. |
| **Scalability** | Single-node vertical scaling only. | Manual resize or additional hosts; Compose is not an autoscaler. | Independent task scaling and rolling replacement; database/broker scaling remains separately managed. |
| **Availability** | Depends on laptop/runner power, network and local Docker. No HA/DR. | One VM is a single point of failure; EBS survives instance replacement but not a complete DR plan. | Better infrastructure replacement and service-level HA options; HA/multi-AZ increases cost and configuration. |
| **Operational effort** | Lowest; 'docker compose up -d --build'. | Medium: OS patches, Docker, TLS, firewall, backups, logs and rollback. | Highest initial design effort; less server patching, more IAM/VPC/task-definition/service management. |
| **Database management** | Team operates PostgreSQL container and named volume; migrations run at API startup. | Same initially, with EBS snapshots and restricted access; RDS is a later improvement. | RDS handles engine operations/backups; schema migrations still belong to deployment. |
| **Message broker management** | RabbitMQ container, credentials and health check are team-managed. | RabbitMQ on the VM initially; operational failure shares the VM. | Amazon MQ or another compatible managed broker; service cost and vendor integration added. |
| **Security** | Demo credentials and host-published ports; suitable for local use only. | Security groups, private DB/broker ports, HTTPS reverse proxy, least-privilege deploy user and secret injection required. | Private subnets, IAM task roles, Secrets Manager, TLS/ALB, security groups and CloudWatch; more IAM/VPC failure modes. |
| **Deployment complexity** | Low and reproducible. | Moderate; GitHub Actions can SSH/deploy or trigger a host-side pull. | High; requires ECR/task definitions, networking, ALB target groups, IAM and managed-service connectivity. |
| **Main risks** | Hardware loss, exposed local ports, accidental 'down -v', no backups/HA. | VM outage, migration rollback, forgotten patches/backups, secret leakage and single-host capacity. | Cost overruns, misconfigured IAM/networking, managed-service dependency and incomplete migration/rollback automation. |

## Cost assumptions and sources

Estimates use **us-east-1**, Linux/ARM where available, 730 hours/month, one small educational/demo environment, no free-tier credits, no sustained public traffic, no NAT Gateway, no paid support, no taxes, and minimal backups. The VM estimate assumes a small burstable ARM instance and 30–50 GB gp3 EBS. The Fargate estimate assumes one small Linux task continuously running, one low-traffic ALB, single-AZ small RDS, a single small broker, and a few Secrets Manager secrets. These are order-of-magnitude planning ranges, not quotations: instance class, region, availability mode, data transfer, backup retention and broker choice must be entered into the [AWS Pricing Calculator](https://calculator.aws/).

AWS states that [Fargate pricing](https://aws.amazon.com/fargate/pricing/) is based on vCPU, memory and storage; [EBS gp3 pricing](https://aws.amazon.com/ebs/pricing/) is based on provisioned GB-month plus optional IOPS/throughput; [RDS PostgreSQL pricing](https://aws.amazon.com/rds/postgresql/pricing/) includes instance-hours, storage, backups and transfer; [Amazon MQ pricing](https://aws.amazon.com/amazon-mq/pricing/) includes broker-hours, storage and transfer; [ALB pricing](https://aws.amazon.com/elasticloadbalancing/pricing/) includes load-balancer hours and LCUs; and [Secrets Manager pricing](https://aws.amazon.com/secrets-manager/pricing/) charges $0.40 per secret-month plus API calls. Prices can change; estimates require verification before procurement.

## Risk analysis and recommendation

Local Compose maximizes reproducibility and minimizes cost, but exposes the project to developer hardware failure, accidental volume deletion, unencrypted/demo credentials and lack of disaster recovery. A single EC2 VM adds remote access, EBS persistence, security groups, HTTPS and scheduled backups, but remains a single point of failure and requires patching. ECS/Fargate reduces host maintenance and supports independent application scaling, but introduces IAM/VPC/ALB/task-definition complexity, recurring managed-service charges and vendor dependency. In all options, PostgreSQL migration safety, backup restoration, secret rotation, restricted database/broker access and observability must be tested.

**Recommendation:** use Local Docker Compose for development, integration testing and reproducible university demonstrations; use one EC2 VM for a low-cost externally reachable MVP/demo after adding HTTPS, secret injection and backups; adopt ECS Fargate with managed PostgreSQL and messaging only when independent scaling, managed operations and stronger availability justify the additional architecture and cost. PayLink is **not currently deployed to AWS**.

**Repository evidence:** 'Dockerfile', 'docker-compose.yml', '.env.example', 'src/server.ts', 'src/app.controller.ts', 'src/infrastructure/database/prisma.service.ts', Prisma migrations, '.github/workflows/ci.yml', 'docs/deployment-comparison-and-rollback.md', and the absence of 'scripts/perf/payment-load.mjs' in the checked-out workspace.
