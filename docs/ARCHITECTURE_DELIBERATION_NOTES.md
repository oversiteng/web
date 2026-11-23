# Architecture Deliberation & Decision Log

**Date:** November 23, 2026  
**Project:** Oversite WebApp & API  
**Context:** Technical and architectural review session addressing current bottlenecks, operational costs, infrastructure scalability, and reliability downsides.

---

## 🎯 Objectives
1. Evaluate team feedback and architectural proposals on bottlenecks, infrastructure, and costs.
2. Objectively deliberate on trade-offs (scalability, operational overhead, cost, developer velocity, migration complexity).
3. Document agreed decisions and derive concrete implementation/remediation blueprints.

---

## 📋 Deliberation Points & Decision Records

### Point 1: Stateful vs. Managed Services & Infrastructure Maturity

#### 1. Raised Proposal
* Self-hosting PostgreSQL & Redis on a single VPS creates a Single Point of Failure (SPOF) and operational overhead for backups and disaster recovery.
* Migrate PostgreSQL to a managed provider (RDS or Neon) sooner rather than later for automated point-in-time recovery (PITR).
* Keep Nginx, Redis, and application workers on the VPS for now.
* Add CloudFront CDN in front of S3 assets to reduce latency and S3 egress costs.
* Defer container orchestration (ECS / EKS) until traffic and revenue justify it.

#### 2. Technical & Cost Analysis
* **PostgreSQL on VPS vs Managed:**
  * *Current State:* Running multiple PostgreSQL instances (`oversite_postgres`, `oversite_dev_postgres`) on a 2GB RAM `t3.small` forces ~870MB into swap. Risk of OOM or disk corruption during resource spikes.
  * *AWS RDS Cost:* Adding `db.t4g.micro` adds ~$18–$25/month.
  * *Neon Cost:* Free tier available / $19/month pro tier; native database branching for dev/staging/prod; automated continuous PITR backups without consuming VPS memory.
* **CloudFront CDN:**
  * S3 in `us-east-2` has high latency (~200ms) for West African users. CloudFront has an edge point of presence (PoP) in Lagos, Nigeria, reducing media latency to <30ms.
  * Covered under AWS 1TB/month Always Free Tier.
* **Orchestration (ECS / EKS) & ElastiCache:**
  * EKS control plane is $73/mo; ECS with ALB is ~$18–$25/mo base. ElastiCache is ~$14/mo base.
  * Adopting them now would more than quadruple infrastructure spend prematurely.

#### 3. Sealed Decision & Derived Approach
1. **Database:** Migrate PostgreSQL off the single VPS to a managed service (**Neon** as primary candidate due to serverless branching and zero-idle cost; **RDS** as enterprise backup). Free up ~40% of EC2 RAM and guarantee automated backups/PITR.
2. **CDN:** Place **AWS CloudFront** in front of S3 media buckets. Zero extra cost, massive mobile latency improvement.
3. **Compute & Orchestration:** **Remain on Docker Compose on EC2**. Next.js and services remain containerized and stateless for effortless future migration to ECS when traffic justifies it.
4. **Redis:** **Retain Redis on VPS** (or use Upstash serverless Redis if memory demands require total VPS state evacuation). Defer ElastiCache.
5. **Immediate Safeguard:** Enable automated AWS EBS Data Lifecycle Manager (DLM) snapshots (daily snapshots cost pennies) for the VPS disk until the DB migration is complete.

---

### Point 2: Worker Isolation, Blast Radius, Connection Pooling & Webhook Reliability

#### 1. Raised Proposal
* **Blast Radius:** Running Web, DB, Workers, and Redis in one process/container pool risks CPU/memory starvation (e.g., heavy PDF generation or batch emails taking down the API and payment webhooks).
* **Worker Isolation:** Isolate BullMQ background workers into separate Docker containers with strict resource limits (`mem_limit`, `cpus`).
* **Connection Pooling:** Use PgBouncer (or managed connection pooler) to prevent Node.js/Drizzle from saturating PostgreSQL connection limits under traffic spikes.
* **Streaming/SSE Realtime:** Ensure Nginx disables buffering (`proxy_buffering off;`) and configures long read timeouts for SSE/WebSocket streams.
* **Webhook Reliability:** Ensure payment webhooks are idempotent, log raw payloads, and acknowledge immediately.
* **Hardware Sizing:** Suggests 4 vCPU / 8GB RAM for comfortable self-hosting ($20–$40/mo).

#### 2. Technical & Cost Analysis
* **Worker Resource Starvation:** A heavy PDF generation task (Puppeteer/pdfkit) can spike RAM by 300MB–600MB. If unconstrained, it triggers Linux OOM killer on the VPS. Container-level constraints are mandatory.
* **Nginx SSE Buffering:** Default Nginx buffering breaks real-time SSE (`/chats/sse`) and WebSocket updates by holding response chunks.
* **Connection Saturation:** Managed serverless DB (Neon) includes a built-in PgBouncer pooler at zero extra configuration cost.
* **Hardware Economics:** Moving to an 8GB instance on AWS (`t3.large`) costs ~$60/mo (too high). Offloading PostgreSQL to Neon frees ~800MB RAM, allowing the existing $15/mo `t3.small` (2GB RAM + 2GB swap) to easily host Web + Worker + Redis safely.

#### 3. Sealed Decision & Derived Approach
1. **Container Isolation:** In `docker-compose*.yml`, define a standalone `worker` service decoupled from `web`. Assign explicit resource constraints (`mem_limit: 512m`, `cpus: "0.75"`).
2. **Nginx Realtime Rules:** Configure dedicated Nginx location blocks for `/api/v1/admin/chats/sse` and WebSocket paths with `proxy_buffering off;`, `proxy_cache off;`, and `proxy_read_timeout 86400s;`.
3. **Database Connection Pooling:** Utilize Neon's pooled connection endpoint (`-pooler`) for Web and Worker runtimes to eliminate connection starvation.
4. **Webhook Hardening:** Maintain strict idempotency keys in `payments/webhook/route.ts` and ensure Paystack webhook verification returns `200 OK` promptly before dispatching async tasks.
5. **Instance Sizing Strategy:** Keep the current AWS `t3.small` instance by offloading PostgreSQL. Re-evaluate VPS tier only if sustained CPU utilization exceeds 70%.

---

### Point 3: Reverse Proxy Security, Nginx Vulnerabilities & CVE Management

#### 1. Raised Proposal
* Recent Nginx CVEs target HTTP/2 flow control and HTTP/3 packet processing (heap buffer overflows, use-after-free DoS).
* Pin Docker image tags and avoid unpinned `nginx:latest`.
* Disable unused modules (HTTP/3, mail proxy) if not strictly necessary.
* Introduce automated vulnerability scanning (Trivy / Docker Scout) in CI/CD.

#### 2. Technical & Current State Analysis
* **Deployment Topology:** Nginx on the Oversite VPS runs as a **native Ubuntu systemd service** (`nginx/1.28.3`), rather than in Docker. This avoids container networking overhead and stale container base images.
* **Information Disclosure:** Nginx currently emits `Server: nginx/1.28.3 (Ubuntu)` in response headers, advertising exact patch level and OS to scanners.
* **Security Patch Delivery:** As a native package, Nginx security updates can be automated via Ubuntu's `unattended-upgrades` without rebuild cycles.
* **Container Scanning Scope:** Docker image scanning is still essential for the application containers (`oversite-web`, `oversite-payment`, `worker`).

#### 3. Sealed Decision & Derived Approach
1. **Banner Masking:** Enable `server_tokens off;` across `/etc/nginx/nginx.conf` on the VPS to strip version numbers and OS identification from all responses.
2. **Automated Host Patching:** Ensure `unattended-upgrades` is configured on the Ubuntu host to automatically apply security advisories for Nginx and OpenSSL.
3. **Protocol Simplicity:** Retain standard HTTP/1.1 and stable HTTP/2; avoid enabling experimental HTTP/3/QUIC modules until production CDN offloading is introduced.
4. **Rate Limiting:** Add Nginx connection and request rate-limiting blocks (`limit_req_zone`) to mitigate HTTP/2 stream multiplexing exhaustion and brute-force attacks.
5. **CI/CD Image Auditing:** Add a fast, non-blocking **Trivy** scan step in `.github/workflows/deploy.yml` for Next.js and Payment Docker images to catch critical CVEs before deployment.

---

### Point 4: Compute Evolution — EC2 + Docker Compose vs. AWS ECS on Fargate

#### 1. Raised Proposal
* Evaluate whether to continue running containerized workloads on a self-managed EC2 instance (via Docker Compose) versus migrating compute to AWS ECS on Fargate.
* ECS on Fargate eliminates underlying OS/server patching, integrates natively with Application Load Balancers (ALB), and allows independent horizontal autoscaling of Web vs. Worker tasks.
* A self-managed EC2 instance offers maximal control and lowest upfront cost, but requires managing host upgrades, Docker storage, and manual failover.

#### 2. Technical & Strategic Analysis
* **Operational Overhead vs. Cost:**
  * *Current EC2 (`t3.small`):* Costs ~$15/month compute + $3.60 public IP. Total control over Docker Compose stacks, but single-node host failure drops all services.
  * *The "Enterprise AWS Trap":* Moving directly to full Multi-AZ ECS Fargate with dual-AZ ALBs and NAT Gateways incurs an **idle cost of ~$180–$220/month** before handling significant user traffic.
* **Pragmatic Compromise:**
  * By enforcing **strict statelessness** in our Next.js and Worker containers (all media direct to S3, sessions in JWT/Redis, configuration via environment variables), the codebase remains 100% portable.
  * We retain our low-cost EC2 + Docker Compose setup today, and can cut over to ECS Fargate in the future with zero code refactoring once traffic and revenue justify the ALB baseline expense.

#### 3. Sealed Decision & Derived Approach
1. **Stateless Discipline:** Keep application containers strictly stateless (presigned S3 uploads, externalized configuration) so moving between EC2 and ECS requires zero application code changes.
2. **Graduated Evolution Path:**
   * *Stage 1 (Current MVP):* 1x EC2 (`t3.small`) + Docker Compose (Web, Worker, Redis) + Managed Postgres (Neon) + S3/CloudFront (~$25/mo).
   * *Stage 2 (Public Launch):* Introduce an Application Load Balancer (ALB) for HTTPS termination and zero-downtime rolling deploys (~$45–$65/mo).
   * *Stage 3 (High-Scale SLA):* Graduate containers to AWS ECS on Fargate across 2 Availability Zones with independent autoscaling for Web and Worker tasks (~$180+/mo).

---

### Point 5: Load Testing, Resiliency Drills & Cost Anomaly Controls

#### 1. Raised Proposal
* Do not guess capacity or prematurely re-architect; benchmark the single-host baseline using **k6** against representative peak traffic mixes (e.g. 70% reads, 20% searches, 10% writes).
* Measure failure modes: test what happens if an app host dies, a DB failover occurs, or worker jobs spike.
* Implement a cheap, specific health check (`/readyz` or `/api/health`) that verifies process readiness without cascading dependency failures.
* Establish cost ceilings: set up AWS Budgets (alerts at 50%, 80%, 100%), enable Cost Anomaly Detection, and avoid NAT Gateway bandwidth pitfalls by using S3 Gateway Endpoints.

#### 2. Technical & Execution Analysis
* **Benchmarking Baseline:** A single `t3.small` with PostgreSQL offloaded to Neon should comfortably sustain 50–120 RPS of standard API reads/writes if indexed properly. We need measured empirical data via k6 to verify this.
* **Readiness vs Liveness:** Next.js currently has no isolated `/api/health` route that decouples process health from external third-party service latency.
* **AWS Budgeting:** Currently, no automated AWS budget alarm is set up on the account, which allowed the billing question to arise reactively.

#### 3. Sealed Decision & Derived Approach
1. **Health Check Endpoint:** Create a fast, lightweight `GET /api/v1/health` route returning process uptime, memory status, and DB ping.
2. **k6 Load Testing Suite:** Add a repeatable load test script in `scripts/load-test.js` to establish our baseline RPS, p95 latency (<300ms for reads, <700ms for writes), and error rate (<0.5%).
3. **AWS Budget Alerts:** Configure an AWS Budget alert at **$30/month** (with notifications sent to engineering) and enable AWS Cost Anomaly Detection.
4. **VPC S3 Gateway Endpoint:** When multi-subnet private VPC architecture is adopted, immediately attach a free AWS S3 Gateway Endpoint to keep media and Docker layer transfers off NAT gateways.

---

## 🚀 Executive Action Blueprint

### Phase 1: NOW (Immediate Hardening & Risk Elimination — Sprint 1)
* **Goal:** Eliminate data loss risk, free up ~40% server RAM, and secure reverse proxy at **$0 extra cost**.
1. **Prune Docker Build Cache:** Run `docker builder prune -f` on the VPS to immediately reclaim ~12 GB of disk space (dropping disk utilization from 78% to ~35%).
2. **Nginx Security & Streaming Rules:** Set `server_tokens off;` in `/etc/nginx/nginx.conf` (mask OS/version). Add `proxy_buffering off;` and `proxy_read_timeout 86400s;` for real-time SSE chat routes.
3. **Isolate Worker Container:** Decouple `worker` into a dedicated service in `docker-compose*.yml` with resource constraints (`mem_limit: 512m`, `cpus: 0.75`) so heavy PDF watermarking or email dispatching cannot starve web/payment processes.
4. **Migrate PostgreSQL to Managed (Neon):** Switch connection strings to Neon Serverless Postgres with built-in connection pooling (`-pooler`). Decommission local PostgreSQL container on the VPS to free ~800MB RAM and guarantee automated Point-in-Time Recovery (PITR).
5. **AWS Budget Alert:** Configure a $30/month spending alert in AWS Cost Management.

---

### Phase 2: THEN (Pre-Launch Verification & Acceleration — Sprint 2)
* **Goal:** Maximize mobile speed, establish empirical capacity benchmarks, and verify disaster recovery before public onboarding.
1. **CloudFront CDN for S3:** Place AWS CloudFront in front of the S3 media bucket to route Nigerian/West African traffic via Lagos edge servers (<30ms latency, zero extra cost on 1TB free tier).
2. **Lightweight Health Endpoint:** Implement `GET /api/v1/health` for decoupled process and uptime monitoring.
3. **k6 Capacity Baseline:** Benchmark single-host throughput (10, 25, 50, 100 RPS) across the 70/20/10 read/search/write traffic mix.
4. **Disaster Recovery Drill:** Rehearse restoring database state from backup and measure recovery time.
5. **CI/CD Security Gate:** Add Trivy container image vulnerability auditing to `.github/workflows/deploy.yml`.

---

### Phase 3: LATER (When Traffic Hits — Scale & Redundancy Triggers)
* **Goal:** Expand infrastructure only when empirical metrics and business revenue justify higher baseline costs.
1. **Trigger: Sustained CPU > 70% or High Concurrency:**
   * Introduce an AWS Application Load Balancer (ALB) and autoscale across 2+ stateless app containers (either via EC2 Auto Scaling Groups or a zero-code-change migration to AWS ECS on Fargate).
2. **Trigger: Database Connection or Storage Contention:**
   * Scale Neon compute units or migrate to AWS RDS Multi-AZ PostgreSQL with read-replicas for reporting queries.
3. **Trigger: Background Job Queue Backlog:**
   * Autoscale the worker container pool independently based on BullMQ Redis queue latency (`oversite:queue:jobs`).

