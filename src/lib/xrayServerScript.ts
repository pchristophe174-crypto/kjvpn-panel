export interface VpsScriptOptions {
  hostOverride: string;
  port: number;
  profileName: string;
  transport: 'tcp' | 'grpc' | 'ws';
  grpcServiceName: string;
  wsHost: string;
  wsPath: string;
  wsSecurity: 'none' | 'tls';
  sni: string;
  fingerprint: 'chrome' | 'firefox' | 'safari' | 'ios' | 'android' | 'edge';
  enableBbr: boolean;
  configureUfw: boolean;
  blockPrivateIps: boolean;
  blockBitTorrent: boolean;
  includeQrTerminal: boolean;
}

export const SNI_PRESETS = [
  { host: 'www.cloudflare.com', label: 'Cloudflare', note: 'Très stable, faible latence EU' },
  { host: 'www.microsoft.com', label: 'Microsoft', note: 'Excellent masquage TLS 1.3' },
  { host: 'www.apple.com', label: 'Apple', note: 'Support HTTP/2 & TLS 1.3 natif' },
  { host: 'dl.google.com', label: 'Google DL', note: 'Haute disponibilité mondiale' },
  { host: 'www.samsung.com', label: 'Samsung', note: 'Bonne alternative CDN' },
] as const;

export const DEFAULT_VPS_OPTIONS: VpsScriptOptions = {
  hostOverride: '',
  port: 443,
  profileName: 'Mon-VPS-Reality',
  transport: 'tcp',
  grpcServiceName: 'veltro-grpc',
  wsHost: '',
  wsPath: '/vless-ws',
  wsSecurity: 'none',
  sni: 'www.cloudflare.com',
  fingerprint: 'chrome',
  enableBbr: true,
  configureUfw: false,
  blockPrivateIps: true,
  blockBitTorrent: true,
  includeQrTerminal: true,
};

function sanitizeShellSingleQuoted(value: string): string {
  return value.replace(/'/g, `'\\''`);
}

function sanitizeProfileRemark(value: string): string {
  const cleaned = value.trim().replace(/[^a-zA-Z0-9._-]/g, '-').replace(/-+/g, '-').replace(/(^-|-$)/g, '');
  return cleaned || 'Veltro-VPS';
}

function sanitizeHostOrSni(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9.:[\]-]/g, '');
}

function sanitizeWsPath(value: string): string {
  const raw = value.trim().replace(/[^a-zA-Z0-9/_-]/g, '');
  if (!raw) return '/vless-ws';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export function generateXrayServerScript(opts: VpsScriptOptions): string {
  const port = Math.min(65535, Math.max(1, Math.floor(Number(opts.port) || 443)));
  const sni = sanitizeHostOrSni(opts.sni) || 'www.cloudflare.com';
  const hostOverride = sanitizeHostOrSni(opts.hostOverride);
  const remark = sanitizeProfileRemark(opts.profileName);
  const grpcService = opts.grpcServiceName.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'veltro-grpc';
  const wsHost = sanitizeHostOrSni(opts.wsHost);
  const wsPath = sanitizeWsPath(opts.wsPath);
  const fp = opts.fingerprint;

  const isWs = opts.transport === 'ws';
  const isReality = !isWs;
  const isWsTls = isWs && opts.wsSecurity === 'tls';
  const explicitSni = sanitizeHostOrSni(opts.sni);
  const effectiveSni = isWsTls
    ? explicitSni || wsHost || hostOverride || 'www.cloudflare.com'
    : sni;

  const routingRules: string[] = [];
  if (opts.blockPrivateIps) {
    routingRules.push(`      {
        "type": "field",
        "ip": ["geoip:private"],
        "outboundTag": "block"
      }`);
  }
  if (opts.blockBitTorrent) {
    routingRules.push(`      {
        "type": "field",
        "protocol": ["bittorrent"],
        "outboundTag": "block"
      }`);
  }

  const routingBlock =
    routingRules.length > 0
      ? `,
  "routing": {
    "domainStrategy": "AsIs",
    "rules": [
${routingRules.join(',\n')}
    ]
  }`
      : '';

  const clientFlowConfig = opts.transport === 'tcp' ? ',\n            "flow": "xtls-rprx-vision"' : '';

  const wsHostConfig = wsHost ? `,\n          "host": "${wsHost}"` : '';
  const streamNetworkBlock =
    opts.transport === 'grpc'
      ? `        "network": "grpc",
        "grpcSettings": {
          "serviceName": "${grpcService}"
        },`
      : isWs
        ? `        "network": "ws",
        "wsSettings": {
          "path": "${wsPath}"${wsHostConfig}
        },`
        : `        "network": "tcp",`;

  const securityBlock = isReality
    ? `        "security": "reality",
        "realitySettings": {
          "show": false,
          "dest": "\${SNI}:443",
          "xver": 0,
          "serverNames": [
            "\${SNI}"
          ],
          "privateKey": "\${PRIVATE_KEY}",
          "shortIds": [
            "",
            "\${SHORT_ID}"
          ]
        }`
    : isWsTls
      ? `        "security": "tls",
        "tlsSettings": {
          "serverName": "\${SNI}",
          "certificates": [
            {
              "certificateFile": "/etc/ssl/veltro/fullchain.pem",
              "keyFile": "/etc/ssl/veltro/privkey.pem"
            }
          ]
        }`
      : `        "security": "none"`;

  const encodedWsPath = encodeURIComponent(wsPath);
  const wsHostQuery = wsHost ? `&host=${encodeURIComponent(wsHost)}` : '';

  const uriParams =
    opts.transport === 'grpc'
      ? `encryption=none&security=reality&sni=${sni}&fp=\${FP}&pbk=\${PUBLIC_KEY}&sid=\${SHORT_ID}&spx=%2F&type=grpc&serviceName=${grpcService}&mode=gun`
      : isWs
        ? isWsTls
          ? `encryption=none&security=tls&sni=${encodeURIComponent(effectiveSni)}&alpn=http%2F1.1&fp=\${FP}&allowInsecure=1&type=ws&path=${encodedWsPath}${wsHostQuery}`
          : `encryption=none&security=none&type=ws&path=${encodedWsPath}${wsHostQuery}`
        : `encryption=none&flow=xtls-rprx-vision&security=reality&sni=${sni}&fp=\${FP}&pbk=\${PUBLIC_KEY}&sid=\${SHORT_ID}&spx=%2F&type=tcp`;

  const hostLine = hostOverride
    ? `SERVER_HOST='${sanitizeShellSingleQuoted(hostOverride)}'`
    : `SERVER_HOST="$(curl -4fsS --max-time 6 https://api.ipify.org || curl -4fsS --max-time 6 https://ifconfig.me || hostname -I | awk '{print $1}')"`;

  const pkgList = opts.includeQrTerminal
    ? 'curl openssl jq ca-certificates qrencode'
    : 'curl openssl jq ca-certificates';

  const bbrSection = opts.enableBbr
    ? `
# Activation de TCP BBR pour de meilleurs débits longue distance
log "Activation de TCP BBR..."
cat >/etc/sysctl.d/99-veltro-bbr.conf <<'EOF'
net.core.default_qdisc=fq
net.ipv4.tcp_congestion_control=bbr
EOF
sysctl --system >/dev/null 2>&1 || true
`
    : '';

  const ufwSection = opts.configureUfw
    ? `
# Configuration du pare-feu UFW (SSH port 22 + port détecté préservés avant activation)
if command -v ufw >/dev/null 2>&1 || apt-get install -y -qq ufw >/dev/null 2>&1; then
  log "Configuration du pare-feu UFW (SSH + ${port}/tcp)..."
  ufw allow 22/tcp >/dev/null 2>&1 || true
  SSH_PORT="$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}' || true)"
  if [ -n "\${SSH_PORT:-}" ] && [ "\${SSH_PORT}" != "22" ]; then
    ufw allow "\${SSH_PORT}/tcp" >/dev/null 2>&1 || true
  fi
  ufw allow "${port}/tcp" >/dev/null 2>&1 || true
  ufw --force enable >/dev/null 2>&1 || true
fi
`
    : '';

  const qrBlock = opts.includeQrTerminal
    ? `
if command -v qrencode >/dev/null 2>&1; then
  echo ""
  echo "Scannez ce QR code depuis v2rayNG / NekoBox / Happ :"
  qrencode -t ANSIUTF8 -m 1 "\${VLESS_URI}"
fi
`
    : '';

  const credStep = isReality
    ? `# 4. Vérification rapide de la cible SNI Reality
log "Vérification de la cible Reality (\${SNI}:443)..."
if ! curl -sI --max-time 5 "https://\${SNI}" >/dev/null 2>&1; then
  warn "La cible \${SNI} n'a pas répondu en HTTPS. Vérifiez l'accès sortant ou changez de SNI."
fi

# 5. Génération des identifiants cryptographiques
log "Génération de l'UUID VLESS, des clés x25519 et du Short ID..."
UUID="$("$XRAY_BIN" uuid | tr -d '\\r\\n ')"
KEY_OUTPUT="$("$XRAY_BIN" x25519)"

# Compatible Xray v1.8 (Private key / Public key) et v25+/v26+ (PrivateKey / Password)
PRIVATE_KEY="$(printf '%s\\n' "$KEY_OUTPUT" | awk -F':' '{k=tolower($1); if (k ~ /^private[ ]?key/) {v=$2; gsub(/^[ \\t]+|[ \\t\\r]+$/, "", v); print v; exit}}')"
PUBLIC_KEY="$(printf '%s\\n' "$KEY_OUTPUT" | awk -F':' '{k=tolower($1); if (k ~ /^(public[ ]?key|password)/) {v=$2; gsub(/^[ \\t]+|[ \\t\\r]+$/, "", v); print v; exit}}')"
SHORT_ID="$(openssl rand -hex 8)"

if [ -z "$UUID" ] || [ -z "$PRIVATE_KEY" ] || [ -z "$PUBLIC_KEY" ]; then
  printf '%s\\n' "$KEY_OUTPUT"
  die "Impossible d'extraire les clés x25519 depuis 'xray x25519'."
fi`
    : isWsTls
      ? `# 4. Génération d'un certificat TLS auto-signé si absent (remplaçable par Let's Encrypt)
mkdir -p /etc/ssl/veltro
chmod 755 /etc/ssl/veltro
if [ ! -f /etc/ssl/veltro/fullchain.pem ] || [ ! -f /etc/ssl/veltro/privkey.pem ]; then
  log "Génération du certificat TLS auto-signé pour \${SNI}..."
  openssl req -x509 -nodes -newkey ec:<(openssl ecparam -name prime256v1) \\
    -keyout /etc/ssl/veltro/privkey.pem \\
    -out /etc/ssl/veltro/fullchain.pem \\
    -days 365 -subj "/CN=\${SNI}" >/dev/null 2>&1
fi
# Le service xray s'exécute sous un utilisateur dédié (souvent 'nobody')
XRAY_SVC_USER="$(systemctl show -p User --value xray 2>/dev/null || true)"
[ -n "\${XRAY_SVC_USER:-}" ] || XRAY_SVC_USER="nobody"
if id "$XRAY_SVC_USER" >/dev/null 2>&1; then
  chown "$XRAY_SVC_USER" /etc/ssl/veltro/privkey.pem /etc/ssl/veltro/fullchain.pem
fi
chmod 600 /etc/ssl/veltro/privkey.pem
chmod 644 /etc/ssl/veltro/fullchain.pem

# 5. Génération de l'UUID VLESS
log "Génération de l'UUID VLESS WebSocket..."
UUID="$("$XRAY_BIN" uuid | tr -d '\\r\\n ')"
[ -n "$UUID" ] || die "Impossible de générer l'UUID VLESS."`
      : `# 4. Génération de l'UUID VLESS
log "Génération de l'UUID VLESS WebSocket..."
UUID="$("$XRAY_BIN" uuid | tr -d '\\r\\n ')"
[ -n "$UUID" ] || die "Impossible de générer l'UUID VLESS."`;

  const infoDetails = isReality
    ? `Transport    : ${opts.transport.toUpperCase()} / Reality${opts.transport === 'tcp' ? ' (xtls-rprx-vision)' : ` (serviceName=${grpcService})`}
SNI          : \${SNI}
Fingerprint  : \${FP}
UUID         : \${UUID}
Public Key   : \${PUBLIC_KEY}
Short ID     : \${SHORT_ID}`
    : `Transport    : WebSocket (${isWsTls ? 'TLS' : 'Sans TLS'})
Host WS      : ${wsHost || '(aucun)'}
Path WS      : ${wsPath}${isWsTls ? `\nSNI TLS      : \${SNI}` : ''}
UUID         : \${UUID}`;

  const modeTitle =
    opts.transport === 'tcp'
      ? 'VLESS + Reality + XTLS-Vision'
      : opts.transport === 'grpc'
        ? 'VLESS + Reality + gRPC'
        : `VLESS + WebSocket (${isWsTls ? 'TLS' : 'HTTP/CDN'})`;

  return `#!/usr/bin/env bash
# ==============================================================================
# Installation automatisée Xray-core (${modeTitle})
# Généré par Veltro pour Ubuntu 22.04+ / Debian 12+
# ==============================================================================

# Protection : empêche de fermer le terminal SSH si le script est collé ou "sourcé"
(
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

PORT="${port}"
SNI="${effectiveSni}"
FP="${fp}"
REMARK="${remark}"
CONFIG_PATH="/usr/local/etc/xray/config.json"
INFO_PATH="/root/veltro-vless-info.txt"
LOG_PATH="/var/log/veltro-install.log"

mkdir -p /var/log
exec > >(tee -a "$LOG_PATH") 2>&1

log()  { printf '\\n\\033[1;32m[Veltro]\\033[0m %s\\n' "$*"; }
warn() { printf '\\033[1;33m[Attention]\\033[0m %s\\n' "$*"; }
die()  { printf '\\033[1;31m[Erreur]\\033[0m %s\\nJournal complet : %s\\n' "$*" "$LOG_PATH"; exit 1; }

log "Démarrage de l'installation (journal : \${LOG_PATH})..."

# 1. Vérification des droits root et de l'OS
if [ "$(id -u)" -ne 0 ]; then
  die "Exécutez ce script en root : sudo bash install-xray-vless.sh"
fi

if ! command -v apt-get >/dev/null 2>&1; then
  die "Ce script cible Ubuntu / Debian (apt-get requis)."
fi

# 2. Dépendances système
log "Installation des dépendances (${pkgList})..."
apt-get update -y -qq
apt-get install -y -qq ${pkgList}

# 3. Installation de Xray-core (ignorée si déjà installé)
if [ -x /usr/local/bin/xray ] || command -v xray >/dev/null 2>&1; then
  log "Xray-core déjà présent : $(command -v xray || echo /usr/local/bin/xray)"
else
  log "Installation officielle de Xray-core..."
  bash -c "$(curl -fsSL https://github.com/XTLS/Xray-install/raw/main/install-release.sh)" @ install </dev/null
fi

XRAY_BIN="$(command -v xray || echo /usr/local/bin/xray)"
[ -x "$XRAY_BIN" ] || die "Binaire xray introuvable après installation."

${credStep}

# 6. Écriture de la configuration serveur Xray
log "Écriture de \${CONFIG_PATH}..."
if [ -f "$CONFIG_PATH" ]; then
  cp "$CONFIG_PATH" "\${CONFIG_PATH}.bak.$(date +%Y%m%d%H%M%S)"
fi

mkdir -p "$(dirname "$CONFIG_PATH")"
cat >"$CONFIG_PATH" <<EOF
{
  "log": {
    "loglevel": "warning"
  },
  "inbounds": [
    {
      "tag": "vless-in",
      "listen": "0.0.0.0",
      "port": \${PORT},
      "protocol": "vless",
      "settings": {
        "clients": [
          {
            "id": "\${UUID}"${clientFlowConfig}
          }
        ],
        "decryption": "none"
      },
      "streamSettings": {
${streamNetworkBlock}
${securityBlock}
      },
      "sniffing": {
        "enabled": true,
        "destOverride": [
          "http",
          "tls",
          "quic"
        ],
        "routeOnly": true
      }
    }
  ],
  "outbounds": [
    {
      "tag": "direct",
      "protocol": "freedom"
    },
    {
      "tag": "block",
      "protocol": "blackhole"
    }
  ]${routingBlock}
}
EOF

# 7. Validation stricte avant démarrage
log "Validation de la configuration Xray..."
"$XRAY_BIN" run -test -config "$CONFIG_PATH"
${bbrSection}${ufwSection}
# 8. Activation et redémarrage du service systemd
log "Démarrage du service xray..."
systemctl enable xray >/dev/null 2>&1
systemctl restart xray
sleep 1

if ! systemctl is-active --quiet xray; then
  journalctl -u xray -n 30 --no-pager || true
  die "Le service xray ne s'est pas lancé correctement."
fi

# 9. Génération du lien VLESS prêt pour Veltro / Android
${hostLine}
[ -n "$SERVER_HOST" ] || die "Impossible de détecter l'IP publique du VPS."

VLESS_URI="vless://\${UUID}@\${SERVER_HOST}:\${PORT}?${uriParams}#\${REMARK}"

umask 077
cat >"$INFO_PATH" <<EOF
Date         : $(date -u +"%Y-%m-%d %H:%M:%S UTC")
Serveur      : \${SERVER_HOST}:\${PORT}
${infoDetails}

Lien VLESS :
\${VLESS_URI}
EOF
chmod 600 "$INFO_PATH"

log "Installation terminée avec succès !"
echo "------------------------------------------------------------------------------"
echo "Serveur     : \${SERVER_HOST}:\${PORT}"
echo "Fichier     : \${INFO_PATH} (chmod 600)"
echo "------------------------------------------------------------------------------"
echo ""
echo "Lien VLESS à coller dans Veltro (Profils -> Importer URI) :"
echo ""
echo "\${VLESS_URI}"
echo ""
${qrBlock}
echo "------------------------------------------------------------------------------"
echo "Commandes utiles :"
echo "  Statut      : systemctl status xray"
echo "  Journaux    : journalctl -u xray -f"
echo "  Redémarrer  : systemctl restart xray"
echo "  Désinstaller: bash -c \"\$(curl -fsSL https://github.com/XTLS/Xray-install/raw/main/install-release.sh)\" @ remove --purge"
echo "------------------------------------------------------------------------------"
)
`;
}
