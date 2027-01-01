# Wivre on a Linux server

[CLI guide](../docs/en/cli.md) · [Docker and Kubernetes](../docs/en/deploy.md) · [Recovery](../docs/operations/RECOVERY.md)

The [systemd unit](wivre-loopback.service) runs one SQLite gateway on `127.0.0.1:18090`. Use it for private access over SSH. Choose a free local forwarding port if Wivre Desktop is already running.

## Install

Choose the Linux CLI archive for your CPU from [Releases](https://github.com/tinelese/wivre/releases). Verify it against the release’s `SHA256SUMS` and extract it in a new directory. Save [wivre-loopback.service](wivre-loopback.service) beside the extracted `wivre` binary.

On a new host with systemd, create a dedicated service account and install the verified binary. Skip the first command if the restricted user already exists.

```sh
sudo useradd --system --home-dir /var/lib/wivre --shell /usr/sbin/nologin wivre
version=$(./wivre version)
sudo install -d -o root -g root -m 0755 "/opt/wivre-runtime/versions/$version"
sudo install -o root -g root -m 0755 ./wivre "/opt/wivre-runtime/versions/$version/wivre"
sudo ln -sfn "/opt/wivre-runtime/versions/$version" /opt/wivre-runtime/current
sudo install -o root -g root -m 0644 ./wivre-loopback.service /etc/systemd/system/wivre.service
sudo systemctl daemon-reload
sudo systemctl enable --now wivre.service
sudo systemctl is-active wivre.service
curl -fsS http://127.0.0.1:18090/health
```

The service writes to `/var/lib/wivre` with mode `0700`. Check the listener with `ss -ltn`. It should bind to the IPv4 loopback address only. Use `sudo journalctl -u wivre.service` for startup errors. Keep logs private.

## Connect from your computer

Replace the example account and host. Leave this terminal open.

```sh
ssh -N -L 18091:127.0.0.1:18090 user@gateway.example.org
```

Open <http://127.0.0.1:18091/> and set up the owner. Use `wivre status --url http://127.0.0.1:18091` to check the tunnel. Keep unauthenticated first setup off shared networks. Remote Wivre Desktop and Android connections need a trusted HTTPS endpoint.

## Upgrade

Stop incoming requests and run `sudo systemctl stop wivre.service`. Take a [consistent backup](../docs/operations/RECOVERY.md) and retain the old version directory. Install the new binary in its own version directory, change the `current` symlink and start the service. Verify health, owner access, history and one client. A rollback also requires the old database snapshot.
