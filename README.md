# PayLink

**PayLink** is a digital wallet and bill payment backend that allows customers to pay electricity, water, mobile, and internet bills using their wallet balance.

## Project Overview

PayLink is developed as part of the Advanced Software Engineering course. The project focuses on software architecture, reliable payment processing, integration with external billers, automated testing, containerization, and CI/CD.

## Technology Stack

- Node.js
- TypeScript
- Express
- PostgreSQL
- Docker
- Docker Compose
- GitHub Actions
- Jest
- ts-jest
- ESLint

## Project Structure

```text
PayLink/
├── src/
│   ├── app.ts
│   └── server.ts
├── tests/
│   └── app.test.ts
├── config/
│   ├── env.ts
│   ├── eslint.config.mjs
│   └── jest.config.ts
├── docs/
│   ├── requirements.md
│   ├── prompt-log.md
│   ├── diagrams.md
│   └── design/
├── .github/
│   └── workflows/
│       └── ci.yml
├── Dockerfile
├── docker-compose.yml
├── package.json
├── tsconfig.json
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 22 or later
- npm
- Docker
- Docker Compose

### Clone the Repository

```bash
git clone https://github.com/islammeawy/Paylink.git
cd Paylink
```

### Run with Docker Compose

```bash
docker compose up --build
```

Docker Compose starts:

- the PayLink API on port `3000`
- PostgreSQL on port `5432`

### API

Base URL:

```text
http://localhost:3000
```

Health check:

```http
GET /health
```

Example response:

```json
{
  "status": "OK",
  "message": "API is healthy and running"
}
```

## Development

Install dependencies:

```bash
npm ci
```

Run the development server:

```bash
npm run dev
```

Run tests:

```bash
npm test
```

Run linting:

```bash
npm run lint
```

Build the application:

```bash
npm run build
```

Start the compiled application:

```bash
npm start
```

## DevOps

PayLink uses Docker Compose to run the API and PostgreSQL database. The GitHub Actions workflow in `.github/workflows/ci.yml` automatically runs dependency installation, linting, tests, and the TypeScript build on pushes and pull requests to `main` or `develop`.

## Documentation

- Requirements: `docs/requirements.md`
- Architecture and design: `docs/diagrams.md`
- Design diagrams: `docs/design/`
- AI prompt log: `docs/prompt-log.md`

## Team

Advanced Software Engineering project — 4 students.
