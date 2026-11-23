# Oversite WebApp — Environments & Operations Reference

Single source of truth for container names, ports, databases, and operational commands across **Local** and **Dev (`dev.oversite.ng`)** environments.

> **Security Note**: Never commit plaintext passwords, API secrets, or private keys to this file.

---

## 1. Environment Matrix

| Component | Local (`localhost:3000`) | Online Dev (`dev.oversite.ng`) |
|---|---|---|
| **Web Container** | `oversite_web_app` (`3000:3000`) | `oversite_dev_web` (`3001:3000`) |
| **PostgreSQL Container** | `oversite_postgres` (`5433:5432`) | `oversite_dev_postgres` (`5432/tcp` internal) |
| **PostgreSQL DB Name** | `oversitedb` | `oversitedb_dev` |
| **PostgreSQL User** | `oversite_user` | `oversite_user` |
| **Redis Container** | `oversite_redis` (`6379:6379`) | `oversite_dev_redis` (`6379/tcp` internal) |
| **Payment Container** | `oversite_payment_service` (`4000:4000`) | `oversite_dev_payment` (`4001:4000`) |
| **Worker Container** | `oversite_worker` (`npm run worker`) | *(add to dev compose if not running)* |
| **SSH Target** | N/A | `ubuntu@dev.oversite.ng` (key: `oversite-key.pem`) |

> **Important**: On the `dev.oversite.ng` EC2 host, `oversite_postgres` also exists alongside `oversite_dev_postgres`, but **`dev.oversite.ng` (`oversite_dev_web`) uses `oversite_dev_postgres` / `oversitedb_dev`**—not `oversite_postgres` / `oversitedb`.

---

## 2. Common Operational Commands

### 2.1 SSH into `dev.oversite.ng`
```bash
ssh -i oversite-key.pem ubuntu@dev.oversite.ng
```

### 2.2 Check Running Containers on `dev.oversite.ng`
```bash
ssh -n -i oversite-key.pem ubuntu@dev.oversite.ng "docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'"
```

### 2.3 Query Users in `oversitedb_dev` (Dev)
```bash
ssh -n -i oversite-key.pem ubuntu@dev.oversite.ng "docker exec oversite_dev_postgres psql -U oversite_user -d oversitedb_dev -c 'SELECT id, email, role, is_active FROM users ORDER BY role, created_at;'"
```

### 2.4 Query Users in `oversitedb` (Local)
```bash
docker exec oversite_postgres psql -U oversite_user -d oversitedb -c "SELECT id, email, role, is_active FROM users ORDER BY role, created_at;"
```

### 2.5 Reset Local Operational Tables (Preserving Admin Accounts)
```bash
docker exec oversite_postgres psql -U oversite_user -d oversitedb -c "TRUNCATE TABLE task_chats, report_media, task_reports, task_milestones, payments, payout_transactions, notifications, tasks, properties, user_sessions, agent_wallets, agent_profiles RESTART IDENTITY CASCADE; DELETE FROM users WHERE role NOT IN ('ADMIN', 'SUPER_ADMIN');"
docker exec oversite_redis redis-cli FLUSHDB
```

---

## 3. Known Schema & Auth Notes
- `users.email` in `oversitedb_dev` does **not** currently have a `UNIQUE` constraint—use `UPDATE` (if the email exists) or `INSERT` (if it does not) rather than `ON CONFLICT (email)`.
- `SUPER_ADMIN` email: `oversiteng@gmail.com` (verified & active on both Local `oversitedb` and Dev `oversitedb_dev`).
- Always use `users.avatarUrl` for profile pictures (never fall back to KYC passport verification photos).

