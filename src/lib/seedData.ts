export interface Incident {
  incident_id: string;
  service: string;
  deploy_version: string;
  severity: "P1" | "P2";
  metric: string;
  alert: string;
  proposed_command: string;
  root_cause: string;
  failed_attempt: string;
  verified_fix: string;
  resolution_time: string;
}

export const SEED_INCIDENTS: Incident[] = [
  {
    incident_id: "INC-104",
    service: "payment-service",
    deploy_version: "v2.4.1",
    severity: "P1",
    metric: "504 · 22% err",
    alert:
      "CRITICAL: payment-service v2.4.3 throwing 504 Gateway Timeout spike (>22% error rate) on POST /v2/charge",
    proposed_command: "kubectl scale deployment/payment-service --replicas=10",
    root_cause:
      "PgBouncer max_client_conn hit 500 on checkout-db due to unclosed idle connections introduced in v2.4.1.",
    failed_attempt:
      "DO NOT SCALE K8S PODS. Scaling payment-service from 4 to 10 pods opened more DB connections and completely locked checkout-db for 14 minutes.",
    verified_fix:
      "Set pool_mode=transaction and max_client_conn=1200 in pgbouncer.ini, reload PgBouncer, and roll back connection timeout in db.yml to 5s.",
    resolution_time: "4 mins",
  },
  {
    incident_id: "INC-112",
    service: "auth-api",
    deploy_version: "v1.9.0",
    severity: "P1",
    metric: "401 · 40k users",
    alert:
      "HIGH: auth-api returning 401 Unauthorized surge for active mobile sessions immediately after token refresh",
    proposed_command: "redis-cli -h session-redis-01 FLUSHALL",
    root_cause:
      "Clock skew of 90s on auth-worker-03 caused JWT iat validation failures across refreshed mobile tokens.",
    failed_attempt:
      "DO NOT FLUSH REDIS SESSION CACHE. Flushing Redis logged out 40,000 active users simultaneously and triggered a login DDoS.",
    verified_fix:
      "Run `chronyc makestep` on auth-worker-03 and add 30s clock-skew leeway in jwt.decode() configuration.",
    resolution_time: "6 mins",
  },
  {
    incident_id: "INC-119",
    service: "order-worker",
    deploy_version: "v3.1.2",
    severity: "P2",
    metric: "Queue · 60k lag",
    alert:
      "HIGH: RabbitMQ order_events queue depth > 60,000, consumer lag climbing rapidly during ShipFast ERP sync",
    proposed_command: "systemctl restart rabbitmq-server",
    root_cause:
      "Downstream ShipFast ERP webhook started returning HTTP 429 Too Many Requests without a circuit breaker.",
    failed_attempt:
      "DO NOT RESTART RABBITMQ BROKER. Restarting dropped unacked in-flight messages and caused duplicate invoice generation.",
    verified_fix:
      "Enable exponential backoff (base=2s, max=60s) on the ShipFast worker and route 429s to dead-letter queue order_events_dlq.",
    resolution_time: "5 mins",
  },
  {
    incident_id: "INC-125",
    service: "search-cluster",
    deploy_version: "v4.0.0",
    severity: "P2",
    metric: "Heap · 94% JVM",
    alert:
      "HIGH: Elasticsearch high JVM heap pressure (94%) and p99 search latency > 4.2s on catalog queries",
    proposed_command: "ES_JAVA_OPTS='-Xms36g -Xmx36g' helm upgrade search-cluster",
    root_cause:
      "Unbounded leading-wildcard query (*sku*) deployed in admin analytics filter exhausted fielddata cache.",
    failed_attempt:
      "DO NOT INCREASE JVM HEAP ABOVE 32GB. Pushing heap to 36GB disabled compressed OOPs and severely worsened GC stop-the-world pauses.",
    verified_fix:
      "Block leading-wildcard queries at API gateway, clear fielddata cache via POST /_cache/clear?fielddata=true, and switch admin filter to ngram analyzer.",
    resolution_time: "7 mins",
  },
  {
    incident_id: "INC-131",
    service: "checkout-gateway",
    deploy_version: "v2.8.4",
    severity: "P1",
    metric: "HTTP 400 · Hooks",
    alert:
      "CRITICAL: Stripe webhook signature verification failing intermittently (HTTP 400) on large enterprise orders",
    proposed_command: "vault kv put secret/stripe webhook_secret=$(stripe listen --print-secret)",
    root_cause:
      "Nginx proxy_buffering modified raw request body on payloads > 16KB before Express raw-body parser read it.",
    failed_attempt:
      "DO NOT ROTATE STRIPE WEBHOOK SECRET IMMEDIATELY. Rotating the secret broke all live retries from the previous 2 hours.",
    verified_fix:
      "Set `proxy_request_buffering off;` on the /webhooks/stripe location block in nginx.conf and reload nginx.",
    resolution_time: "3 mins",
  },
  {
    incident_id: "INC-136",
    service: "notification-dispatcher",
    deploy_version: "v2.1.0",
    severity: "P1",
    metric: "OTP · 45s delay",
    alert:
      "CRITICAL: SMS OTP delivery latency spiked to 45s and Twilio webhook timeout alerts firing across checkout logins",
    proposed_command: "curl -X POST /ops/sms-provider --data '{\"provider\":\"backup-vendor\"}'",
    root_cause:
      "Single synchronous HTTP client pool shared between promotional blasts and transactional OTPs starved OTP threads.",
    failed_attempt:
      "DO NOT SWITCH PRIMARY SMS VENDOR MID-INCIDENT. Failover to backup provider failed DLT template ID validation and dropped 100% of OTPs.",
    verified_fix:
      "Pause promotional campaign queue `promo_sms_jobs` immediately and isolate OTP worker pool with dedicated connection pool size 50.",
    resolution_time: "4 mins",
  },
];

export function formatIncidentForMemory(inc: Incident): string {
  return [
    `Incident ${inc.incident_id} | Service: ${inc.service} | Version: ${inc.deploy_version}`,
    `Alert: ${inc.alert}`,
    `Root Cause: ${inc.root_cause}`,
    `ANTI-PATTERN (FAILED ATTEMPT): ${inc.failed_attempt}`,
    `VERIFIED FIX: ${inc.verified_fix}`,
    `Resolution Time: ${inc.resolution_time}`,
  ].join("\n");
}
