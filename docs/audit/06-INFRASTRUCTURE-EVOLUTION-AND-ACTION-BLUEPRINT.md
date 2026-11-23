# Oversite WebApp — Infrastructure Evolution, Deliberations & Action Blueprint (`docs/audit/`)

> **Document Date:** 2026-11-23  
> **Target System:** Oversite WebApp & API (`t3.small` Ubuntu VPS, Docker Compose, PostgreSQL 16, Redis 7, Express Payment Service, Next.js 16)  
> **Status:** Sealed Architectural Decisions & Phased Action Plan

---

## 1. Executive Summary & Context

Following an architectural debrief on current operational bottlenecks, single points of failure (SPOF), and AWS cloud billing (~$24.69/mo), this document formalizes the agreed engineering decisions and categorizes the execution roadmap into three operational horizons:
* **NOW (Immediate Hardening & Risk Elimination — Sprint 1):** Zero-cost stability and resource de-risking.
* **THEN (Pre-Launch Verification & Acceleration — Sprint 2):** Performance benchmarking, latency reduction, and disaster recovery drills.
* **LATER (When Traffic Hits — Scale & Redundancy Triggers):** Measured horizontal scaling and high-availability transitions.

---

## 2. Deliberation Points & Architectural Decisions

### Point 1: Stateful vs. Managed Services & Database Recovery
* **The Reality:** Running multiple PostgreSQL and Redis containers on a 2GB RAM `t3.small` forces ~870MB into swap, risking OOM kills and unrecoverable data loss during traffic or build spikes.
* **Sealed Decision:** 
  1. Migrate PostgreSQL off the single VPS to **Neon Serverless PostgreSQL** (with continuous automated point-in-time recovery and connection pooling).
  2. Free up ~40% of EC2 RAM (~800MB) to allow Next.js, Nginx, and background workers to operate without swap thrashing.
  3. Retain Redis on the VPS for transient cache and queue data.

### Point 2: Worker Isolation, Blast Radius & SSE Real-time Streaming
* **The Reality:** Running background tasks (heavy PDF watermarking, batch emails, escrow releases) in the same process or untamed containers can starve CPU and crash incoming payment webhooks or API requests. Default Nginx buffering breaks real-time Server-Sent Events (SSE).
* **Sealed Decision:**
  1. **Container Isolation:** In `docker-compose*.yml`, define a standalone `worker` service with strict limits (`mem_limit: 512m`, `cpus: "0.75"`).
  2. **Nginx Streaming Rules:** Configure dedicated Nginx location blocks for `/api/v1/admin/chats/sse` and WebSockets with `proxy_buffering off;`, `proxy_cache off;`, and `proxy_read_timeout 86400s;`.
  3. **Connection Pooling:** Use Neon's pooled connection endpoint (`-pooler`) to prevent connection exhaustion.
  4. **Webhook Hardening:** Maintain strict idempotency keys in `payments/webhook/route.ts` and acknowledge Paystack with `200 OK` promptly before dispatching async tasks.

### Point 3: Reverse Proxy Security & CVE Management
* **The Reality:** Nginx was broadcasting its exact version and OS banner (`Server: nginx/1.28.3 (Ubuntu)`), advertising patch levels to automated scanners.
* **Sealed Decision:**
  1. Add `server_tokens off;` to `/etc/nginx/nginx.conf` to strip version numbers and OS identification.
  2. Ensure Ubuntu's `unattended-upgrades` keeps the native host Nginx and OpenSSL packages updated.
  3. Keep protocol simplicity (stable HTTP/1.1 and HTTP/2 with stream rate-limiting; avoid experimental HTTP/3).
  4. Add a fast Trivy container image scan in `.github/workflows/deploy.yml` for application images.

### Point 4: Compute Evolution — EC2 + Docker Compose vs. AWS ECS on Fargate
* **The Reality:** Moving directly to a full Multi-AZ AWS architecture (ALB + 2x NAT Gateways + Multi-AZ RDS + ElastiCache + ECS) carries an **idle cost of ~$180–$220/month** before handling a single user.
* **Sealed Decision:**
  1. **Stateless Discipline:** Keep application containers strictly stateless (presigned S3 uploads, externalized configuration) so moving between EC2 and ECS requires zero application code changes.
  2. **Retain EC2 Today:** Continue running Docker Compose on EC2 (`t3.small`) for MVP.
  3. **Graduated Path:** Graduate to AWS ECS on Fargate only after revenue and sustained traffic justify the load balancer and multi-zone baseline expense.

### Point 5: Load Testing, Resiliency Drills & Cost Anomaly Controls
* **The Reality:** Capacity decisions must be empirical, not theoretical.
* **Sealed Decision:**
  1. Implement a lightweight `GET /api/v1/health` readiness probe.
  2. Add a repeatable k6 load testing suite (`scripts/load-test.js`) benchmarked against a 70/20/10 read/search/write traffic mix.
  3. Configure an AWS Budget alert at **$30/month** and enable AWS Cost Anomaly Detection.

---

## 3. Phased Execution Blueprint

```
┌─────────────────────────────────┐     ┌─────────────────────────────────┐     ┌─────────────────────────────────┐
│     PHASE 1: NOW (Sprint 1)     │     │    PHASE 2: THEN (Sprint 2)     │     │   PHASE 3: LATER (Scale Hits)   │
│   Hardening & Risk Elimination  │ ──► │  Pre-Launch QA & Acceleration   │ ──► │    Redundancy & Multi-AZ        │
│          Cost: ~$25/mo          │     │          Cost: ~$25/mo          │     │         Cost: ~$180+/mo         │
└─────────────────────────────────┘     └─────────────────────────────────┘     └─────────────────────────────────┘
```

### Phase 1: NOW (Immediate Hardening & Risk Elimination)
* [ ] **1. Prune Docker Build Cache:** Run `docker builder prune -f` on the VPS to immediately reclaim **~12 GB** of disk space (drops disk utilization from 78% to ~35%).
* [ ] **2. Nginx Security & Streaming Rules:** Set `server_tokens off;` in `/etc/nginx/nginx.conf` and apply `proxy_buffering off;` and `proxy_read_timeout 86400s;` for real-time SSE chat routes.
* [ ] **3. Isolate Worker Container:** Decouple `worker` into a dedicated service in `docker-compose*.yml` with resource constraints (`mem_limit: 512m`, `cpus: 0.75`) so heavy PDF watermarking or email dispatching cannot starve web/payment processes.
* [ ] **4. Migrate PostgreSQL to Managed (Neon):** Switch connection strings to Neon Serverless Postgres with built-in connection pooling (`-pooler`). Decommission local PostgreSQL container on the VPS to free ~800MB RAM and guarantee automated Point-in-Time Recovery (PITR).
* [ ] **5. AWS Budget Alert:** Configure a $30/month spending alert in AWS Cost Management.

### Phase 2: THEN (Pre-Launch Verification & Acceleration)
* [ ] **1. CloudFront CDN for S3:** Place AWS CloudFront in front of the S3 media bucket to route Nigerian/West African traffic via Lagos edge servers (<30ms latency, zero extra cost on 1TB free tier).
* [ ] **2. Lightweight Health Endpoint:** Implement `GET /api/v1/health` for decoupled process and uptime monitoring.
* [ ] **3. k6 Capacity Baseline:** Benchmark single-host throughput (10, 25, 50, 100 RPS) across the 70/20/10 read/search/write traffic mix.
* [ ] **4. Disaster Recovery Drill:** Rehearse restoring database state from backup and measure recovery time.
* [ ] **5. CI/CD Security Gate:** Add Trivy container image vulnerability auditing to `.github/workflows/deploy.yml`.

### Phase 3: LATER (When Traffic Hits — Scale & Redundancy Triggers)
* [ ] **Trigger 1: Sustained CPU > 70% or High Concurrency (>500 active users):**
  * Introduce an AWS Application Load Balancer (ALB) and autoscale across 2+ stateless app containers (either via EC2 Auto Scaling Groups or a zero-code-change migration to AWS ECS on Fargate).
* [ ] **Trigger 2: Database Connection or Storage Contention:**
  * Scale Neon compute units or migrate to AWS RDS Multi-AZ PostgreSQL with read-replicas for reporting queries.
* [ ] **Trigger 3: Background Job Queue Backlog:**
  * Autoscale the worker container pool independently based on BullMQ Redis queue latency (`oversite:queue:jobs`).

