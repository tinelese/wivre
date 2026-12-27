# VPS loopback deployment

This service template keeps Wivre on the VPS but binds its HTTP gateway to <code>127.0.0.1:18090</code>. It is intended for SSH-tunnel administration until a domain, HTTPS termination, and remote access policy are configured. Do not change the bind address to a public interface to avoid the tunnel.

## Package and file layout

Use a successful, owner-triggered GitHub Actions candidate artifact for <code>linux-amd64</code>. Verify the downloaded package against that artifact's <code>SHA256SUMS</code>. Install only the <code>wivre</code> executable from the package under a versioned, root-owned directory, then make <code>/opt/wivre-runtime/current</code> a symlink to that directory.

For example, if the candidate source revision is <code>0123456789abcdef0123456789abcdef01234567</code>, install the server binary as <code>/opt/wivre-runtime/versions/0123456789abcdef0123456789abcdef01234567/wivre</code> and point <code>/opt/wivre-runtime/current</code> to the version directory. The path and SHA above are examples only. Use the full SHA from the successful candidate artifact and preserve its matching checksums.

## Install and start

Create the restricted service account and runtime directories. Keep all application state outside the Git checkout.

<pre><code>sudo useradd --system --home-dir /var/lib/wivre --shell /usr/sbin/nologin wivre
sudo install -d -o root -g root -m 0755 /opt/wivre-runtime /opt/wivre-runtime/versions
sudo install -d -o root -g root -m 0755 /opt/wivre-runtime/versions/&lt;full-source-sha&gt;
sudo install -o root -g root -m 0755 ./wivre /opt/wivre-runtime/versions/&lt;full-source-sha&gt;/wivre
sudo ln -sfn /opt/wivre-runtime/versions/&lt;full-source-sha&gt; /opt/wivre-runtime/current
sudo install -o root -g root -m 0644 deploy/wivre-loopback.service /etc/systemd/system/wivre.service
sudo systemctl daemon-reload
sudo systemctl enable --now wivre.service</code></pre>

The service stores its SQLite database under <code>/var/lib/wivre</code>, with mode <code>0700</code>. It does not import data from an earlier VPS or create a backup of one. If this VPS has no existing Wivre database, the web page will show the ordinary first-use initialization flow. Complete that flow from a local browser through the SSH tunnel.

## Connect from a local browser

Run this on the computer that will use Wivre, leaving the SSH session open:

<pre><code>ssh -p 24180 -L 18090:127.0.0.1:18090 root@fr5.switched.cloud</code></pre>

Open <code>http://127.0.0.1:18090/</code> on that same computer. The port-forward is carried inside SSH. The VPS service itself has no public HTTP listener.

## Check the service

<pre><code>sudo systemctl is-enabled wivre.service
sudo systemctl is-active wivre.service
sudo ss -ltnp | grep '127.0.0.1:18090'
curl --fail --silent http://127.0.0.1:18090/meta/wivre.json</code></pre>

The expected listener address is exactly <code>127.0.0.1:18090</code>. If it shows <code>0.0.0.0</code>, <code>[::]</code>, or the VPS public address, stop the service and correct its environment before proceeding.

## Identity and first-use security

The desktop app uses a per-device owner secret and a short-lived, single-use loopback handoff. This standalone VPS template uses Wivre's first-use owner initialization flow. Wivre does not implement a native WebAuthn passkey login. For a team, configure an HTTPS OIDC provider that supports passkeys. Keep SSH tunnel access as the only path until HTTPS, OIDC, and the intended remote access controls are verified.

## Updates and backup

Before a server update, stop writes and create an SQLite-consistent copy outside the service directory. Verify the copy before swapping <code>/opt/wivre-runtime/current</code>, then restart and check the instance and login. Keep at least one known-good executable and one verified data backup. A public GitHub repository and a CI package do not contain this VPS's database, owner credentials, provider secrets, logs, or plugin private data.
