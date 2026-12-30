export type VpsProtocolTab = 'vless' | 'udp' | 'payload' | 'ssh';

export interface UdpVpsOptions {
  port: number;
  portRangeStart: number;
  portRangeEnd: number;
  obfs: string;
  configureUfw: boolean;
  enableBbr: boolean;
}

export interface PayloadVpsOptions {
  port: number;
  forwardHost: string;
  forwardPort: number;
  useTls: boolean;
  sni: string;
  responseBanner: string;
  configureUfw: boolean;
  enableBbr: boolean;
}

export interface SshVpsOptions {
  port: number;
  sshBackendPort: number;
  useTls: boolean;
  sni: string;
  initialUser: string;
  createTunnelOnlyUser: boolean;
  configureUfw: boolean;
  enableBbr: boolean;
}

export const DEFAULT_UDP_VPS_OPTIONS: UdpVpsOptions = {
  port: 5667,
  portRangeStart: 6000,
  portRangeEnd: 19999,
  obfs: 'zivpn',
  configureUfw: false,
  enableBbr: true,
};

export const DEFAULT_PAYLOAD_VPS_OPTIONS: PayloadVpsOptions = {
  port: 8080,
  forwardHost: '127.0.0.1',
  forwardPort: 22,
  useTls: false,
  sni: 'cdn.exemple.org',
  responseBanner: 'HTTP/1.1 101 Switching Protocols',
  configureUfw: false,
  enableBbr: true,
};

export const DEFAULT_SSH_VPS_OPTIONS: SshVpsOptions = {
  port: 443,
  sshBackendPort: 22,
  useTls: true,
  sni: 'cdn.exemple.org',
  initialUser: 'client_kjvpn_01',
  createTunnelOnlyUser: true,
  configureUfw: false,
  enableBbr: true,
};

function safeInt(val: number, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

function safeToken(val: string, fallback: string, maxLen = 64): string {
  const cleaned = val.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  return (cleaned || fallback).slice(0, maxLen);
}

function safeHost(val: string, fallback: string): string {
  const cleaned = val.trim().replace(/[^a-zA-Z0-9.:[\]-]/g, '');
  return (cleaned || fallback).slice(0, 253);
}

function safeBanner(val: string): string {
  const cleaned = val.replace(/[\r\n\x00-\x1f\x7f"\\'`$]/g, '').trim();
  return cleaned || 'HTTP/1.1 101 Switching Protocols';
}

export function generateUdpZivpnScript(opts: UdpVpsOptions): string {
  const port = safeInt(opts.port, 1, 65535, 5667);
  const start = safeInt(opts.portRangeStart, 1024, 65534, 6000);
  const end = safeInt(opts.portRangeEnd, start, 65535, 19999);
  const obfs = safeToken(opts.obfs, 'zivpn', 40);

  const bbrBlock = opts.enableBbr
    ? `
# Activation TCP/UDP sysctl buffers + BBR
cat >/etc/sysctl.d/99-kjvpn-udp.conf <<'EOF'
net.core.default_qdisc=fq
net.ipv4.tcp_congestion_control=bbr
net.core.rmem_max=16777216
net.core.wmem_max=16777216
EOF
sysctl --system >/dev/null 2>&1 || true
`
    : '';

  const ufwBlock = opts.configureUfw
    ? `
if command -v ufw >/dev/null 2>&1 || apt-get install -y -qq ufw >/dev/null 2>&1; then
  log "Configuration UFW (SSH + UDP ${port} + plage ${start}:${end})..."
  ufw allow 22/tcp >/dev/null 2>&1 || true
  SSH_PORT="$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}' || true)"
  if [ -n "\${SSH_PORT:-}" ] && [ "\${SSH_PORT}" != "22" ]; then
    ufw allow "\${SSH_PORT}/tcp" >/dev/null 2>&1 || true
  fi
  ufw allow "${port}/udp" >/dev/null 2>&1 || true
  ufw allow "${start}:${end}/udp" >/dev/null 2>&1 || true
  ufw --force enable >/dev/null 2>&1 || true
fi
`
    : '';

  return `#!/usr/bin/env bash
# KJVPN — Installation serveur UDP (modele ZiVPN)
# Compatible Ubuntu 22.04 / 24.04 & Debian 12+
# Le mot de passe est saisi localement (jamais inscrit dans le script).
set -euo pipefail

LISTEN_PORT=${port}
PORT_RANGE_START=${start}
PORT_RANGE_END=${end}
OBFS_MODE="${obfs}"
INSTALL_DIR="/etc/kjvpn-zivpn"
BIN_PATH="/usr/local/bin/zivpn-server"

log()  { printf '\\033[1;32m[KJVPN-UDP]\\033[0m %s\\n' "$*"; }
warn() { printf '\\033[1;33m[AVERT]\\033[0m %s\\n' "$*"; }
die()  { printf '\\033[1;31m[ERREUR]\\033[0m %s\\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Executez ce script en root (sudo bash install-udp-zivpn.sh)."
export DEBIAN_FRONTEND=noninteractive

log "Installation des dependances..."
apt-get update -qq
apt-get install -y -qq curl openssl python3 iproute2 iptables iptables-persistent ca-certificates >/dev/null

# Detection d'architecture
ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|amd64) BIN_ASSET="udp-zivpn-linux-amd64" ;;
  aarch64|arm64) BIN_ASSET="udp-zivpn-linux-arm64" ;;
  *) die "Architecture non prise en charge : $ARCH" ;;
esac

# Telechargement du binaire ZiVPN ou placement manuel
if [ ! -x "$BIN_PATH" ]; then
  log "Telechargement du binaire ZiVPN ($BIN_ASSET)..."
  ZIVPN_URL="https://github.com/zahidbd2/udp-zivpn/releases/latest/download/\${BIN_ASSET}"
  if curl -fL --retry 2 --max-time 60 -o "$BIN_PATH" "$ZIVPN_URL"; then
    chmod +x "$BIN_PATH"
  else
    rm -f "$BIN_PATH"
    warn "Telechargement direct impossible. Placez manuellement le binaire compatible dans $BIN_PATH (chmod +x) puis relancez ce script."
    die "Binaire UDP ZiVPN manquant."
  fi
fi

# Saisie masquee du mot de passe (jamais dans l'historique shell)
echo ""
read -r -s -p "Mot de passe ZiVPN (min 4 caracteres, vide = genere automatiquement) : " ZIVPN_PASS
echo ""
if [ -z "$ZIVPN_PASS" ]; then
  ZIVPN_PASS="$(openssl rand -base64 12 | tr -d '/+=')"
  GENERATED_PASS="oui"
else
  GENERATED_PASS="non"
fi
[ "\${#ZIVPN_PASS}" -ge 4 ] || die "Mot de passe trop court (min 4 caracteres)."

mkdir -p "$INSTALL_DIR"
chmod 700 "$INSTALL_DIR"

# Certificat TLS auto-signe pour le transport QUIC/UDP
if [ ! -f "$INSTALL_DIR/zivpn.crt" ] || [ ! -f "$INSTALL_DIR/zivpn.key" ]; then
  log "Generation du certificat TLS auto-signe..."
  openssl req -x509 -nodes -newkey ec:<(openssl ecparam -name prime256v1) \\
    -keyout "$INSTALL_DIR/zivpn.key" \\
    -out "$INSTALL_DIR/zivpn.crt" \\
    -days 365 -subj "/CN=kjvpn-udp" >/dev/null 2>&1
  chmod 600 "$INSTALL_DIR/zivpn.key"
fi

# Generation de config.json via heredoc protege (permissions 600)
python3 - "$INSTALL_DIR/config.json" "$LISTEN_PORT" "$OBFS_MODE" "$ZIVPN_PASS" <<'PY'
import json, sys
out, port, obfs, pwd = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
cfg = {
    "listen": f":{port}",
    "cert": "/etc/kjvpn-zivpn/zivpn.crt",
    "key": "/etc/kjvpn-zivpn/zivpn.key",
    "obfs": obfs,
    "auth": {
        "mode": "passwords",
        "config": [pwd]
    }
}
with open(out, "w", encoding="utf-8") as f:
    json.dump(cfg, f, indent=2)
PY
chmod 600 "$INSTALL_DIR/config.json"

# Redirection UDP de la plage vers le port principal
PRIMARY_IFACE="$(ip route show default | awk '{print $5; exit}')"
if [ -n "\${PRIMARY_IFACE:-}" ]; then
  log "Redirection UDP \${PORT_RANGE_START}:\${PORT_RANGE_END} -> :\${LISTEN_PORT} sur \${PRIMARY_IFACE}..."
  iptables -t nat -C PREROUTING -i "$PRIMARY_IFACE" -p udp --dport "\${PORT_RANGE_START}:\${PORT_RANGE_END}" -j DNAT --to-destination ":\${LISTEN_PORT}" 2>/dev/null || \\
    iptables -t nat -A PREROUTING -i "$PRIMARY_IFACE" -p udp --dport "\${PORT_RANGE_START}:\${PORT_RANGE_END}" -j DNAT --to-destination ":\${LISTEN_PORT}"
  netfilter-persistent save >/dev/null 2>&1 || true
fi
${bbrBlock}${ufwBlock}
# Service systemd
cat >/etc/systemd/system/kjvpn-zivpn.service <<EOF
[Unit]
Description=KJVPN UDP ZiVPN Server
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/zivpn-server server -c /etc/kjvpn-zivpn/config.json
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now kjvpn-zivpn.service

SERVER_IP="$(curl -4fsS --max-time 6 https://api.ipify.org || hostname -I | awk '{print $1}')"
echo ""
echo "=========================================================="
echo " Serveur UDP (ZiVPN) actif"
echo "----------------------------------------------------------"
echo " IP / Hote      : \${SERVER_IP}"
echo " Port principal : \${LISTEN_PORT}/udp"
echo " Plage ports    : \${PORT_RANGE_START}-\${PORT_RANGE_END}/udp"
echo " Obfuscation    : \${OBFS_MODE}"
if [ "$GENERATED_PASS" = "oui" ]; then
  echo " Mot de passe   : \${ZIVPN_PASS}  (a copier dans le panel)"
else
  echo " Mot de passe   : (celui que vous avez saisi)"
fi
echo " Config         : \${INSTALL_DIR}/config.json (chmod 600)"
echo " Statut         : systemctl status kjvpn-zivpn"
echo "=========================================================="
`;
}

export function generateCustomPayloadScript(opts: PayloadVpsOptions): string {
  const port = safeInt(opts.port, 1, 65535, 8080);
  const forwardHost = safeHost(opts.forwardHost, '127.0.0.1');
  const forwardPort = safeInt(opts.forwardPort, 1, 65535, 22);
  const sni = safeHost(opts.sni, 'cdn.exemple.org');
  const banner = safeBanner(opts.responseBanner);
  const internalPort = opts.useTls ? 18080 : port;

  const tlsSection = opts.useTls
    ? `
# TLS avec stunnel4 devant le proxy HTTP/WebSocket payload
log "Installation et configuration de stunnel4 sur le port ${port}/tcp..."
apt-get install -y -qq stunnel4 >/dev/null
mkdir -p /etc/ssl/kjvpn-payload
if [ ! -f /etc/ssl/kjvpn-payload/fullchain.pem ] || [ ! -f /etc/ssl/kjvpn-payload/privkey.pem ]; then
  openssl req -x509 -nodes -newkey ec:<(openssl ecparam -name prime256v1) \\
    -keyout /etc/ssl/kjvpn-payload/privkey.pem \\
    -out /etc/ssl/kjvpn-payload/fullchain.pem \\
    -days 365 -subj "/CN=${sni}" >/dev/null 2>&1
fi
cat /etc/ssl/kjvpn-payload/fullchain.pem /etc/ssl/kjvpn-payload/privkey.pem >/etc/ssl/kjvpn-payload/stunnel.pem
chmod 600 /etc/ssl/kjvpn-payload/privkey.pem /etc/ssl/kjvpn-payload/stunnel.pem

cat >/etc/stunnel/kjvpn-payload.conf <<EOF
pid = /run/stunnel-kjvpn-payload.pid
[kjvpn-payload]
accept = 0.0.0.0:${port}
connect = 127.0.0.1:${internalPort}
cert = /etc/ssl/kjvpn-payload/stunnel.pem
EOF
sed -i 's/ENABLED=0/ENABLED=1/g' /etc/default/stunnel4 2>/dev/null || true
systemctl enable --now stunnel4 >/dev/null 2>&1 || true
systemctl restart stunnel4 >/dev/null 2>&1 || true
`
    : '';

  const bbrBlock = opts.enableBbr
    ? `
cat >/etc/sysctl.d/99-kjvpn-payload.conf <<'EOF'
net.core.default_qdisc=fq
net.ipv4.tcp_congestion_control=bbr
EOF
sysctl --system >/dev/null 2>&1 || true
`
    : '';

  const ufwBlock = opts.configureUfw
    ? `
if command -v ufw >/dev/null 2>&1 || apt-get install -y -qq ufw >/dev/null 2>&1; then
  log "Configuration UFW (SSH + ${port}/tcp)..."
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow "${port}/tcp" >/dev/null 2>&1 || true
  ufw --force enable >/dev/null 2>&1 || true
fi
`
    : '';

  return `#!/usr/bin/env bash
# KJVPN — Proxy HTTP/WebSocket Custom Payload (relais vers ${forwardHost}:${forwardPort})
# Compatible Ubuntu 22.04 / 24.04 & Debian 12+
set -euo pipefail

LISTEN_BIND="${opts.useTls ? '127.0.0.1' : '0.0.0.0'}"
LISTEN_PORT=${internalPort}
PUBLIC_PORT=${port}
FORWARD_HOST="${forwardHost}"
FORWARD_PORT=${forwardPort}
APP_DIR="/opt/kjvpn-payload"

log()  { printf '\\033[1;32m[KJVPN-PAYLOAD]\\033[0m %s\\n' "$*"; }
die()  { printf '\\033[1;31m[ERREUR]\\033[0m %s\\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Executez ce script en root (sudo bash install-custom-payload.sh)."

log "Installation de python3 et openssl..."
apt-get update -qq
apt-get install -y -qq python3 openssl curl ca-certificates >/dev/null

mkdir -p "$APP_DIR"
cat >"$APP_DIR/proxy.py" <<'PY'
import asyncio
import os
import signal

BIND_HOST = os.environ.get("BIND_HOST", "0.0.0.0")
BIND_PORT = int(os.environ.get("BIND_PORT", "8080"))
TARGET_HOST = os.environ.get("TARGET_HOST", "127.0.0.1")
TARGET_PORT = int(os.environ.get("TARGET_PORT", "22"))
BANNER = os.environ.get("RESPONSE_BANNER", "HTTP/1.1 101 Switching Protocols")

RESPONSE = (
    f"{BANNER}\\r\\n"
    "Upgrade: websocket\\r\\n"
    "Connection: Upgrade\\r\\n\\r\\n"
).encode("ascii", "ignore")

async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            data = await reader.read(16384)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except Exception:
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass

async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    remote_writer = None
    try:
        # Lecture des en-tetes payload HTTP initiaux (max 8 Ko)
        header = await asyncio.wait_for(reader.read(8192), timeout=10.0)
        if not header:
            writer.close()
            return
        writer.write(RESPONSE)
        await writer.drain()

        remote_reader, remote_writer = await asyncio.wait_for(
            asyncio.open_connection(TARGET_HOST, TARGET_PORT),
            timeout=10.0,
        )
        await asyncio.gather(
            pipe(reader, remote_writer),
            pipe(remote_reader, writer),
        )
    except Exception:
        try:
            writer.close()
        except Exception:
            pass
        if remote_writer:
            try:
                remote_writer.close()
            except Exception:
                pass

async def main() -> None:
    server = await asyncio.start_server(handle_client, BIND_HOST, BIND_PORT, reuse_address=True)
    loop = asyncio.get_running_loop()
    stop_event = asyncio.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass
    async with server:
        await stop_event.wait()

if __name__ == "__main__":
    asyncio.run(main())
PY

cat >/etc/systemd/system/kjvpn-payload.service <<EOF
[Unit]
Description=KJVPN Custom Payload HTTP/WS Proxy
After=network.target

[Service]
Type=simple
Environment="BIND_HOST=\${LISTEN_BIND}"
Environment="BIND_PORT=\${LISTEN_PORT}"
Environment="TARGET_HOST=\${FORWARD_HOST}"
Environment="TARGET_PORT=\${FORWARD_PORT}"
Environment="RESPONSE_BANNER=${banner}"
ExecStart=/usr/bin/python3 /opt/kjvpn-payload/proxy.py
Restart=always
RestartSec=2
LimitNOFILE=65535
NoNewPrivileges=true
ProtectSystem=strict
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now kjvpn-payload.service
${tlsSection}${bbrBlock}${ufwBlock}
SERVER_IP="$(curl -4fsS --max-time 6 https://api.ipify.org || hostname -I | awk '{print $1}')"
echo ""
echo "=========================================================="
echo " Proxy Custom Payload actif"
echo "----------------------------------------------------------"
echo " IP / Hote  : \${SERVER_IP}"
echo " Port       : \${PUBLIC_PORT}/tcp (${opts.useTls ? 'TLS / SSL' : 'HTTP'})"
echo " Relais     : \${FORWARD_HOST}:\${FORWARD_PORT}"${opts.useTls ? `\necho " SNI        : ${sni}"` : ''}
echo " Payload ex : GET / HTTP/1.1[crlf]Host: [host][crlf]Upgrade: websocket[crlf]Connection: Upgrade[crlf][crlf]"
echo " Statut     : systemctl status kjvpn-payload"
echo "=========================================================="
`;
}

export function generateCustomSshScript(opts: SshVpsOptions): string {
  const port = safeInt(opts.port, 1, 65535, 443);
  const sshBackendPort = safeInt(opts.sshBackendPort, 1, 65535, 22);
  const sni = safeHost(opts.sni, 'cdn.exemple.org');
  const initialUser = safeToken(opts.initialUser, 'client_kjvpn_01', 32);
  const wsInternalPort = opts.useTls ? 18081 : port;

  const tlsSection = opts.useTls
    ? `
log "Configuration TLS (stunnel4) sur le port ${port}/tcp..."
apt-get install -y -qq stunnel4 >/dev/null
mkdir -p /etc/ssl/kjvpn-ssh
if [ ! -f /etc/ssl/kjvpn-ssh/fullchain.pem ] || [ ! -f /etc/ssl/kjvpn-ssh/privkey.pem ]; then
  openssl req -x509 -nodes -newkey ec:<(openssl ecparam -name prime256v1) \\
    -keyout /etc/ssl/kjvpn-ssh/privkey.pem \\
    -out /etc/ssl/kjvpn-ssh/fullchain.pem \\
    -days 365 -subj "/CN=${sni}" >/dev/null 2>&1
fi
cat /etc/ssl/kjvpn-ssh/fullchain.pem /etc/ssl/kjvpn-ssh/privkey.pem >/etc/ssl/kjvpn-ssh/stunnel.pem
chmod 600 /etc/ssl/kjvpn-ssh/privkey.pem /etc/ssl/kjvpn-ssh/stunnel.pem

cat >/etc/stunnel/kjvpn-ssh.conf <<EOF
pid = /run/stunnel-kjvpn-ssh.pid
[kjvpn-ssh]
accept = 0.0.0.0:${port}
connect = 127.0.0.1:${wsInternalPort}
cert = /etc/ssl/kjvpn-ssh/stunnel.pem
EOF
sed -i 's/ENABLED=0/ENABLED=1/g' /etc/default/stunnel4 2>/dev/null || true
systemctl enable --now stunnel4 >/dev/null 2>&1 || true
systemctl restart stunnel4 >/dev/null 2>&1 || true
`
    : '';

  const userSection = opts.createTunnelOnlyUser
    ? `
# Creation optionnelle d'un compte SSH restreint (tunnel uniquement, sans shell interactif)
echo ""
read -r -p "Creer le compte SSH tunnel-only '\${DEFAULT_USER}' maintenant ? [O/n] : " CREATE_YN
CREATE_YN="\${CREATE_YN:-O}"
if [[ "$CREATE_YN" =~ ^[OoYy]$ ]]; then
  read -r -s -p "Mot de passe pour '\${DEFAULT_USER}' (min 8 caracteres) : " SSH_PASS
  echo ""
  [ "\${#SSH_PASS}" -ge 8 ] || die "Le mot de passe SSH doit contenir au moins 8 caracteres."
  if ! id "$DEFAULT_USER" >/dev/null 2>&1; then
    useradd -M -s /usr/sbin/nologin "$DEFAULT_USER"
  fi
  printf '%s:%s\\n' "$DEFAULT_USER" "$SSH_PASS" | chpasswd
  unset SSH_PASS
  log "Compte tunnel-only '\${DEFAULT_USER}' pret (aucun acces shell)."
fi
`
    : '';

  const bbrBlock = opts.enableBbr
    ? `
cat >/etc/sysctl.d/99-kjvpn-ssh.conf <<'EOF'
net.core.default_qdisc=fq
net.ipv4.tcp_congestion_control=bbr
EOF
sysctl --system >/dev/null 2>&1 || true
`
    : '';

  const ufwBlock = opts.configureUfw
    ? `
if command -v ufw >/dev/null 2>&1 || apt-get install -y -qq ufw >/dev/null 2>&1; then
  log "Configuration UFW (SSH + ${port}/tcp)..."
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow "${sshBackendPort}/tcp" >/dev/null 2>&1 || true
  ufw allow "${port}/tcp" >/dev/null 2>&1 || true
  ufw --force enable >/dev/null 2>&1 || true
fi
`
    : '';

  return `#!/usr/bin/env bash
# KJVPN — Serveur Custom SSH + Proxy HTTP/Payload${opts.useTls ? ' + TLS (stunnel4)' : ''}
# Compatible Ubuntu 22.04 / 24.04 & Debian 12+
set -euo pipefail

LISTEN_BIND="${opts.useTls ? '127.0.0.1' : '0.0.0.0'}"
WS_PORT=${wsInternalPort}
PUBLIC_PORT=${port}
SSH_BACKEND_PORT=${sshBackendPort}
DEFAULT_USER="${initialUser}"
APP_DIR="/opt/kjvpn-ssh-ws"

log()  { printf '\\033[1;32m[KJVPN-SSH]\\033[0m %s\\n' "$*"; }
die()  { printf '\\033[1;31m[ERREUR]\\033[0m %s\\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Executez ce script en root (sudo bash install-custom-ssh.sh)."

log "Installation de python3, openssl et openssh-server..."
apt-get update -qq
apt-get install -y -qq python3 openssl curl ca-certificates openssh-server >/dev/null
systemctl enable --now ssh >/dev/null 2>&1 || systemctl enable --now sshd >/dev/null 2>&1 || true

# Configuration du proxy WS/Payload vers OpenSSH local
mkdir -p "$APP_DIR"
cat >"$APP_DIR/ssh_ws.py" <<'PY'
import asyncio
import os
import signal

BIND_HOST = os.environ.get("BIND_HOST", "0.0.0.0")
BIND_PORT = int(os.environ.get("BIND_PORT", "8080"))
SSH_PORT = int(os.environ.get("SSH_PORT", "22"))

RESPONSE = (
    b"HTTP/1.1 101 Switching Protocols\\r\\n"
    b"Upgrade: websocket\\r\\n"
    b"Connection: Upgrade\\r\\n\\r\\n"
)

async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            data = await reader.read(16384)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except Exception:
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass

async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    remote_writer = None
    try:
        first = await asyncio.wait_for(reader.read(8192), timeout=10.0)
        if not first:
            writer.close()
            return
        writer.write(RESPONSE)
        await writer.drain()
        remote_reader, remote_writer = await asyncio.wait_for(
            asyncio.open_connection("127.0.0.1", SSH_PORT),
            timeout=10.0,
        )
        await asyncio.gather(pipe(reader, remote_writer), pipe(remote_reader, writer))
    except Exception:
        try:
            writer.close()
        except Exception:
            pass
        if remote_writer:
            try:
                remote_writer.close()
            except Exception:
                pass

async def main() -> None:
    server = await asyncio.start_server(handle, BIND_HOST, BIND_PORT, reuse_address=True)
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass
    async with server:
        await stop_event.wait()

if __name__ == "__main__":
    asyncio.run(main())
PY

cat >/etc/systemd/system/kjvpn-ssh-ws.service <<EOF
[Unit]
Description=KJVPN Custom SSH Payload/WS Proxy
After=network.target ssh.service

[Service]
Type=simple
Environment="BIND_HOST=\${LISTEN_BIND}"
Environment="BIND_PORT=\${WS_PORT}"
Environment="SSH_PORT=\${SSH_BACKEND_PORT}"
ExecStart=/usr/bin/python3 /opt/kjvpn-ssh-ws/ssh_ws.py
Restart=always
RestartSec=2
LimitNOFILE=65535
NoNewPrivileges=true
ProtectSystem=strict
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now kjvpn-ssh-ws.service
${tlsSection}${bbrBlock}${ufwBlock}${userSection}
SERVER_IP="$(curl -4fsS --max-time 6 https://api.ipify.org || hostname -I | awk '{print $1}')"
echo ""
echo "=========================================================="
echo " Serveur Custom SSH actif"
echo "----------------------------------------------------------"
echo " IP / Hote      : \${SERVER_IP}"
echo " Port public    : \${PUBLIC_PORT}/tcp (${opts.useTls ? 'TLS / SSL' : 'HTTP / WS'})"
echo " Backend SSH    : 127.0.0.1:\${SSH_BACKEND_PORT}"${opts.useTls ? `\necho " SNI            : ${sni}"` : ''}
echo " Utilisateur    : \${DEFAULT_USER}"
echo " Payload ex     : GET / HTTP/1.1[crlf]Host: [host][crlf]Connection: Keep-Alive[crlf][crlf]"
echo " Statut         : systemctl status kjvpn-ssh-ws"
echo "=========================================================="
`;
}
