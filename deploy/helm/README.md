# Wivre on Kubernetes

[Deployment guide](../../docs/en/deploy.md) · [Chart values](values.yaml) · [Database recovery](../../docs/operations/RECOVERY.md)

The chart uses `ghcr.io/tinelese/wivre` and the version in [Chart.yaml](Chart.yaml). Keep a single writer for SQLite. Set `wivre.image.digest` to the full multi-platform `sha256:…` digest for a reproducible install.

| Database | Prepare in the target namespace | Values |
|---|---|---|
| SQLite | A storage class that can provision a persistent volume | [values-sqlite.yaml](values-sqlite.yaml) |
| Bundled PostgreSQL | Secret `wivre-postgres` with key `password` | [values.yaml](values.yaml) |
| External PostgreSQL | Secret `wivre-db` with a complete connection URI in key `dsn` | [values-production.yaml](values-production.yaml) |

From the repository root, try an isolated SQLite instance. Run the port forward locally, then open <http://127.0.0.1:8090/> and create the owner.

```sh
helm upgrade --install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

For the external database use `-f ./deploy/helm/values-production.yaml`. To use the bundled PostgreSQL database, omit `-f` and its value. Provide Secrets with your normal secret management tooling. Do not commit their values. Check image pull access, persistence, TLS, ingress, timeouts and cluster policy in the actual target environment. Rendered manifest checks do not establish that a cluster or its storage works.
