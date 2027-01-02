import JSZip from 'jszip';
import type { AppSettings, RoutingConfig, VlessProfile } from '../types/vpn';
import { buildXrayConfig } from './vless';
import kjvpnGlobeIcon from '../assets/images/kjvpn_icon_globe_1798549342280.jpg';

export interface GeneratedAndroidFile {
  id: string;
  filename: string;
  path: string;
  language: 'json' | 'kotlin' | 'xml' | 'markdown';
  summary: string;
  content: string;
}

const PRIVATE_IP_CIDRS = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.168.0.0/16',
  '224.0.0.0/4',
  '240.0.0.0/4',
  '::1/128',
  'fc00::/7',
  'fe80::/10',
];

function sanitizeXrayConfigForAndroid(raw: Record<string, unknown>): Record<string, unknown> {
  const cfg = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  const hasFakeDns = Boolean(cfg.fakedns);

  const dns = cfg.dns as { servers?: unknown[] } | undefined;
  if (dns && Array.isArray(dns.servers)) {
    const cleanServers = dns.servers.filter((entry) => {
      if (typeof entry === 'string') {
        if (!hasFakeDns && entry === 'fakedns') return false;
        return !entry.includes('geosite:') && !entry.includes('geoip:');
      }
      if (entry && typeof entry === 'object') {
        const obj = entry as { domains?: unknown[] };
        if (Array.isArray(obj.domains)) {
          obj.domains = obj.domains.filter((d) => typeof d === 'string' && !d.startsWith('geosite:') && !d.startsWith('geoip:'));
          if (obj.domains.length === 0) return false;
        }
      }
      return true;
    });
    dns.servers = cleanServers.length > 0 ? cleanServers : ['1.1.1.1', '8.8.8.8'];
  }

  const inbounds = cfg.inbounds as Array<{ sniffing?: { destOverride?: string[] } }> | undefined;
  if (!hasFakeDns && Array.isArray(inbounds)) {
    for (const ib of inbounds) {
      if (ib.sniffing && Array.isArray(ib.sniffing.destOverride)) {
        ib.sniffing.destOverride = ib.sniffing.destOverride.filter((item) => item !== 'fakedns');
      }
    }
  }

  const routing = cfg.routing as { rules?: Array<Record<string, unknown>> } | undefined;
  if (routing && Array.isArray(routing.rules)) {
    const cleanRules: Array<Record<string, unknown>> = [];
    for (const rule of routing.rules) {
      const next = { ...rule };
      let hadMatcher = false;
      let hasMatcher = false;

      if (Array.isArray(next.domain)) {
        hadMatcher = true;
        const filtered = next.domain.filter(
          (d) => typeof d === 'string' && !d.startsWith('geosite:') && !d.startsWith('geoip:')
        );
        if (filtered.length > 0) {
          next.domain = filtered;
          hasMatcher = true;
        } else {
          delete next.domain;
        }
      }

      if (Array.isArray(next.ip)) {
        hadMatcher = true;
        const expanded: string[] = [];
        for (const item of next.ip) {
          if (typeof item !== 'string') continue;
          if (item === 'geoip:private') {
            expanded.push(...PRIVATE_IP_CIDRS);
          } else if (!item.startsWith('geoip:') && !item.startsWith('geosite:')) {
            expanded.push(item);
          }
        }
        if (expanded.length > 0) {
          next.ip = Array.from(new Set(expanded));
          hasMatcher = true;
        } else {
          delete next.ip;
        }
      }

      if (hadMatcher && !hasMatcher && !next.network && !next.port && !next.inboundTag) {
        continue;
      }
      cleanRules.push(next);
    }
    routing.rules = cleanRules;
  }

  return cfg;
}

export function generateAndroidProjectFiles(
  profile: VlessProfile,
  routing: RoutingConfig,
  settings: AppSettings
): GeneratedAndroidFile[] {
  const xrayJson = JSON.stringify(
    sanitizeXrayConfigForAndroid(buildXrayConfig(profile, routing, settings) as Record<string, unknown>),
    null,
    2
  );
  const whatsappGroupUrl = (() => {
    const defaultUrl = 'https://chat.whatsapp.com/Gz0oHJ2n8YR88eX5WU6HoW';
    try {
      if (typeof window === 'undefined') return defaultUrl;
      const raw = window.localStorage.getItem('kjvpn_panel_state_v1');
      if (!raw) return defaultUrl;
      const parsed = JSON.parse(raw) as { whatsappGroupUrl?: string };
      const url = typeof parsed.whatsappGroupUrl === 'string' ? parsed.whatsappGroupUrl.trim() : '';
      return url.startsWith('https://') ? url : defaultUrl;
    } catch {
      return defaultUrl;
    }
  })();
  const escapedWhatsappUrl = whatsappGroupUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const selectedApps = routing.apps.filter((app) => app.selected);

  const splitTunnelSnippet =
    routing.splitTunnelMode === 'exclude' && selectedApps.length > 0
      ? selectedApps
          .map((app) => `                runCatching { builder.addDisallowedApplication("${app.packageName}") }`)
          .join('\n')
      : routing.splitTunnelMode === 'include' && selectedApps.length > 0
        ? selectedApps
            .map((app) => `                runCatching { builder.addAllowedApplication("${app.packageName}") }`)
            .join('\n')
        : `                // Exclure l'application elle-même pour éviter les boucles de routage\n                runCatching { builder.addDisallowedApplication(packageName) }`;

  const selfExclusionNote =
    routing.splitTunnelMode === 'exclude'
      ? `\n                // Toujours exclure le client VPN lui-même\n                runCatching { builder.addDisallowedApplication(packageName) }`
      : '';

  const ipv6Block = settings.ipv6Enabled
    ? `                .addAddress("fd00:1::2", 126)\n                .addRoute("::", 0)`
    : `                // IPv6 désactivé dans les paramètres`;

  const dnsAddress = (() => {
    const raw = routing.remoteDns || '1.1.1.1';
    const match = raw.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
    return match ? match[1] : '1.1.1.1';
  })();

  const mainActivityKt = `package com.kjvpn.client

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.TrafficStats
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.kjvpn.client.data.KjvpnApiClient
import com.kjvpn.client.data.KjvpnSessionRecord
import com.kjvpn.client.data.KjvpnStatusResponse
import com.kjvpn.client.data.SessionStorage
import com.kjvpn.client.service.VlessVpnService
import com.kjvpn.client.ui.ActivationScreen
import com.kjvpn.client.ui.HistoryScreen
import com.kjvpn.client.ui.HomeScreen
import com.kjvpn.client.ui.KjvpnAnimatedBackdrop
import com.kjvpn.client.ui.KjvpnSplashScreen
import com.kjvpn.client.ui.MediaServicesScreen
import com.kjvpn.client.ui.ProfileScreen
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Palette alignée sur le panel KJVPN (01 Sombre Opérationnel - Obsidian & Émeraude)
private val KjvpnColorScheme = darkColorScheme(
    primary = Color(0xFF10B981),
    onPrimary = Color(0xFF04130E),
    background = Color(0xFF0B0F14),
    onBackground = Color(0xFFF1F5F9),
    surface = Color(0xFF121821),
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = Color(0xFF0D1219),
    onSurfaceVariant = Color(0xFF94A3B8),
    outline = Color(0xFF1E293B)
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = KjvpnColorScheme) {
                KjvpnClientApp()
            }
        }
    }
}

private enum class KjvpnTab(val labelFr: String, val labelEn: String) {
    HOME("Accueil", "Home"),
    HISTORY("Historique", "History"),
    MEDIA("Médias", "Media"),
    PROFILE("Profil", "Profile")
}

@Composable
private fun KjvpnClientApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val storage = remember { SessionStorage(context) }
    val api = remember { KjvpnApiClient(BuildConfig.API_BASE_URL) }

    var deviceKey by remember { mutableStateOf(storage.loadDeviceKey()) }
    var status by remember { mutableStateOf<KjvpnStatusResponse?>(null) }
    var currentTab by remember { mutableStateOf(KjvpnTab.HOME) }
    var isConnected by remember { mutableStateOf(VlessVpnService.isServiceRunning) }
    var isSyncing by remember { mutableStateOf(false) }
    var authError by remember { mutableStateOf<String?>(null) }
    var selectedServerName by remember { mutableStateOf("Mode automatique") }
    var selectedPlanId by remember { mutableStateOf("") }
    var lang by remember { mutableStateOf(storage.loadLanguage()) }
    var autoReconnect by remember { mutableStateOf(storage.loadAutoReconnect()) }
    var sharePc by remember { mutableStateOf(storage.loadSharePc()) }
    var economyMode by remember { mutableStateOf(storage.loadEconomyMode()) }
    var alertsEnabled by remember { mutableStateOf(storage.loadAlertsEnabled()) }

    var activityLogs by remember { mutableStateOf(storage.loadLogs()) }
    var sessions by remember { mutableStateOf(storage.loadSessions()) }
    var connectedSinceMs by remember { mutableStateOf(storage.loadConnectedSince()) }
    var vpnError by remember { mutableStateOf(VlessVpnService.lastError) }

    fun pushLog(level: String, message: String) {
        storage.appendLog(level, message)
        activityLogs = storage.loadLogs()
    }

    fun finishRecordedSession(reason: String) {
        val startMs = storage.loadConnectedSince()
        if (startMs > 0L) {
            val endMs = System.currentTimeMillis()
            val durationSec = ((endMs - startMs) / 1000L).coerceAtLeast(0L)
            val nowRx = TrafficStats.getTotalRxBytes().coerceAtLeast(0L)
            val nowTx = TrafficStats.getTotalTxBytes().coerceAtLeast(0L)
            val rxDelta = (nowRx - storage.loadSessionStartRx()).coerceAtLeast(0L)
            val txDelta = (nowTx - storage.loadSessionStartTx()).coerceAtLeast(0L)
            if (durationSec >= 2L) {
                storage.recordSession(
                    KjvpnSessionRecord(
                        startMs = startMs,
                        endMs = endMs,
                        durationSec = durationSec,
                        rxBytes = rxDelta,
                        txBytes = txDelta,
                        serverName = selectedServerName
                    )
                )
                sessions = storage.loadSessions()
            }
            pushLog("INFO", reason + " (" + (durationSec / 60L) + " min " + (durationSec % 60L) + " s)")
        } else {
            pushLog("INFO", reason)
        }
        storage.saveConnectedSince(0L)
        storage.saveSessionStartTraffic(0L, 0L)
    }

    fun refreshStatus(key: String) {
        scope.launch {
            isSyncing = true
            api.fetchStatus(key)
                .onSuccess { res ->
                    status = res
                    storage.saveClientMeta(res.clientName, res.resellerName, res.deviceId)
                    pushLog("OK", "Abonnement synchronisé · " + res.accountStatus + " · " + res.daysRemaining + " j restants")
                    if (!res.authorized && isConnected) {
                        val stopIntent = Intent(context, VlessVpnService::class.java).apply {
                            action = VlessVpnService.ACTION_STOP
                        }
                        context.startService(stopIntent)
                        finishRecordedSession("Arrêt automatique (abonnement inactif)")
                        connectedSinceMs = 0L
                        isConnected = false
                    }
                }
                .onFailure { err ->
                    pushLog("WARN", "Sync impossible : " + (err.message ?: "serveur injoignable"))
                }
            isSyncing = false
        }
    }

    LaunchedEffect(deviceKey) {
        deviceKey?.let { refreshStatus(it) }
    }

    LaunchedEffect(isConnected) {
        while (isConnected) {
            delay(700L)
            activityLogs = storage.loadLogs()
            if (!VlessVpnService.isStarting && !VlessVpnService.isServiceRunning) {
                isConnected = false
                vpnError = VlessVpnService.lastError
                finishRecordedSession(
                    if (!vpnError.isNullOrBlank()) "Tunnel arrêté : " + vpnError
                    else "Tunnel interrompu"
                )
                connectedSinceMs = 0L
            }
        }
    }

    fun launchService() {
        vpnError = null
        pushLog("INFO", "Demande de connexion · " + selectedServerName)
        val intent = Intent(context, VlessVpnService::class.java).apply {
            action = VlessVpnService.ACTION_START
            putExtra(VlessVpnService.EXTRA_PROFILE_NAME, selectedServerName)
        }
        ContextCompat.startForegroundService(context, intent)
        val now = System.currentTimeMillis()
        storage.saveConnectedSince(now)
        storage.saveSessionStartTraffic(
            TrafficStats.getTotalRxBytes().coerceAtLeast(0L),
            TrafficStats.getTotalTxBytes().coerceAtLeast(0L)
        )
        connectedSinceMs = now
        isConnected = true
    }

    val vpnPrepareLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            pushLog("OK", "Autorisation VPN Android accordée")
            launchService()
        } else {
            pushLog("WARN", "Autorisation VPN Android refusée")
        }
    }

    val notifPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* Le VPN fonctionne même si la notification est refusée */ }

    fun toggleConnection() {
        if (isConnected) {
            context.startService(Intent(context, VlessVpnService::class.java).apply {
                action = VlessVpnService.ACTION_STOP
            })
            finishRecordedSession("Déconnexion manuelle")
            connectedSinceMs = 0L
            vpnError = null
            isConnected = false
            return
        }

        if (status?.authorized == false) {
            pushLog("WARN", "Connexion bloquée : abonnement inactif ou suspendu")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        val prepareIntent = VpnService.prepare(context)
        if (prepareIntent != null) {
            vpnPrepareLauncher.launch(prepareIntent)
        } else {
            launchService()
        }
    }

    val hardwareDeviceId = remember { storage.getHardwareDeviceId() }
    var showSplash by remember { mutableStateOf(true) }

    if (showSplash) {
        KjvpnSplashScreen(onFinished = { showSplash = false })
        return
    }

    if (deviceKey.isNullOrBlank()) {
        ActivationScreen(
            deviceUid = hardwareDeviceId,
            isLoading = isSyncing,
            errorMessage = authError,
            onActivate = { rawToken ->
                val clean = rawToken.trim().uppercase()
                if (clean.isEmpty()) {
                    authError = "Saisissez votre jeton d'activation KJVPN."
                    return@ActivationScreen
                }
                scope.launch {
                    isSyncing = true
                    authError = null
                    val deviceLabel = "\${Build.MANUFACTURER} \${Build.MODEL}".trim()
                    api.activateToken(clean, deviceLabel, hardwareDeviceId)
                        .onSuccess { res ->
                            storage.saveDeviceKey(res.deviceKey)
                            deviceKey = res.deviceKey
                            refreshStatus(res.deviceKey)
                        }
                        .onFailure { err ->
                            authError = err.message ?: "Jeton invalide ou serveur injoignable."
                        }
                    isSyncing = false
                }
            }
        )
        return
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF07191E), Color(0xFF0A1118), Color(0xFF061217))
                )
            )
    ) {
        KjvpnAnimatedBackdrop()
        Scaffold(
            containerColor = Color.Transparent,
            bottomBar = {
                NavigationBar(containerColor = Color(0xFF0D1219).copy(alpha = 0.84f)) {
                KjvpnTab.entries.forEach { tab ->
                    val selected = currentTab == tab
                    val label = if (lang == "fr") tab.labelFr else tab.labelEn
                    NavigationBarItem(
                        selected = selected,
                        onClick = { currentTab = tab },
                        icon = {
                            val icon = when (tab) {
                                KjvpnTab.HOME -> Icons.Rounded.Home
                                KjvpnTab.HISTORY -> Icons.Rounded.BarChart
                                KjvpnTab.MEDIA -> Icons.Rounded.Movie
                                KjvpnTab.PROFILE -> Icons.Rounded.Person
                            }
                            Icon(imageVector = icon, contentDescription = label)
                        },
                        label = { Text(label) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = Color(0xFF10B981),
                            selectedTextColor = Color(0xFF10B981),
                            indicatorColor = Color(0xFF10B981).copy(alpha = 0.14f),
                            unselectedIconColor = Color(0xFF94A3B8),
                            unselectedTextColor = Color(0xFF94A3B8)
                        )
                    )
                }
            }
        }
    ) { innerPadding ->
        val currentStatus = status
        when (currentTab) {
            KjvpnTab.HOME -> {
                val effectiveWhatsapp = currentStatus?.whatsappUrl?.takeIf { it.startsWith("https://") }
                    ?: BuildConfig.WHATSAPP_GROUP_URL.takeIf { it.startsWith("https://") }
                    ?: ""
                val effectiveStatus = currentStatus?.accountStatus
                    ?: if (currentStatus?.authorized == false) "suspendu" else "actif"
                val effectivePlanDays = currentStatus?.planDurationDays
                    ?: (currentStatus?.daysRemaining ?: 30).coerceAtLeast(1)
                val effectiveElapsedDays = currentStatus?.elapsedDays
                    ?: (effectivePlanDays - (currentStatus?.daysRemaining ?: 0)).coerceIn(0, effectivePlanDays)
                val effectiveCreatedBy = currentStatus?.createdBy?.takeIf { it.isNotBlank() }
                    ?: currentStatus?.resellerName?.takeIf { it.isNotBlank() }
                    ?: storage.loadResellerName()

                val clientPlans = currentStatus?.plans.orEmpty()
                val activePlan = clientPlans.firstOrNull { it.id == selectedPlanId } ?: clientPlans.firstOrNull()
                val effectiveQuotaUsed = activePlan?.quotaUsedGo ?: (currentStatus?.quotaUsedGo ?: 0.0)
                val effectiveQuotaTotal = activePlan?.quotaTotalGo ?: (currentStatus?.quotaTotalGo ?: 0.0)
                val effectiveExpLabel = activePlan?.expirationDate ?: (currentStatus?.expirationDate ?: "—")
                val effectiveDaysLeft = activePlan?.daysRemaining ?: (currentStatus?.daysRemaining ?: 0)
                val effectivePlanDaysFinal = activePlan?.planDurationDays ?: effectivePlanDays

                HomeScreen(
                    modifier = Modifier.padding(innerPadding),
                    clientName = currentStatus?.clientName ?: storage.loadClientName(),
                    resellerName = effectiveCreatedBy,
                    accountStatus = effectiveStatus,
                    planDurationDays = effectivePlanDaysFinal,
                    elapsedDays = effectiveElapsedDays,
                    deviceId = currentStatus?.deviceId ?: storage.loadDeviceId(),
                    quotaUsedGo = effectiveQuotaUsed,
                    quotaTotalGo = effectiveQuotaTotal,
                    expirationLabel = effectiveExpLabel,
                    daysLeft = effectiveDaysLeft,
                    plans = clientPlans,
                    selectedPlanId = activePlan?.id ?: "",
                    servers = currentStatus?.servers.orEmpty(),
                    selectedServerName = selectedServerName,
                    isConnected = isConnected,
                    connectedSinceMs = connectedSinceMs,
                    vpnError = vpnError,
                    isSyncing = isSyncing,
                    isFr = lang == "fr",
                    activityLogs = activityLogs,
                    whatsappUrl = effectiveWhatsapp,
                    onToggleConnection = ::toggleConnection,
                    onSelectPlan = { plan ->
                        selectedPlanId = plan.id
                        pushLog("INFO", "Forfait sélectionné : " + plan.name)
                        if (isConnected) {
                            toggleConnection()
                        }
                    },
                    onSelectServer = {
                        selectedServerName = it
                        pushLog("INFO", "Serveur sélectionné : " + it)
                    },
                    onRefresh = { deviceKey?.let { refreshStatus(it) } },
                    onClearLogs = {
                        storage.clearLogs()
                        activityLogs = emptyList()
                    },
                    onShareLogs = {
                        val content = activityLogs.joinToString("\\n").ifBlank { "Aucun événement enregistré." }
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_SUBJECT, "Journal d'activité KJVPN")
                            putExtra(Intent.EXTRA_TEXT, content)
                        }
                        runCatching {
                            context.startActivity(Intent.createChooser(sendIntent, "Partager le journal KJVPN"))
                        }
                    },
                    onOpenWhatsapp = { url ->
                        if (url.startsWith("https://")) {
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                            }
                        }
                    },
                    onOpenMedia = { currentTab = KjvpnTab.MEDIA },
                    onOpenProfile = { currentTab = KjvpnTab.PROFILE }
                )
            }
            KjvpnTab.HISTORY -> HistoryScreen(
                modifier = Modifier.padding(innerPadding),
                quotaUsedGo = currentStatus?.quotaUsedGo ?: 0.0,
                sessions = sessions,
                isFr = lang == "fr"
            )
            KjvpnTab.MEDIA -> MediaServicesScreen(
                modifier = Modifier.padding(innerPadding),
                services = currentStatus?.services.orEmpty(),
                isFr = lang == "fr"
            )
            KjvpnTab.PROFILE -> ProfileScreen(
                modifier = Modifier.padding(innerPadding),
                clientName = currentStatus?.clientName ?: storage.loadClientName(),
                resellerName = currentStatus?.resellerName ?: storage.loadResellerName(),
                deviceId = currentStatus?.deviceId ?: storage.loadDeviceId(),
                expirationLabel = currentStatus?.expirationDate ?: "—",
                language = lang,
                autoReconnect = autoReconnect,
                sharePc = sharePc,
                economyMode = economyMode,
                alertsEnabled = alertsEnabled,
                onLanguageChange = {
                    lang = it
                    storage.saveLanguage(it)
                },
                onAutoReconnectChange = {
                    autoReconnect = it
                    storage.saveAutoReconnect(it)
                },
                onSharePcChange = {
                    sharePc = it
                    storage.saveSharePc(it)
                },
                onEconomyModeChange = {
                    economyMode = it
                    storage.saveEconomyMode(it)
                },
                onAlertsChange = {
                    alertsEnabled = it
                    storage.saveAlertsEnabled(it)
                },
                onRefreshServers = { deviceKey?.let { refreshStatus(it) } },
                onClearLocalData = {
                    if (isConnected) toggleConnection()
                    storage.clearAll()
                    status = null
                    deviceKey = null
                },
                onLogout = {
                    if (isConnected) toggleConnection()
                    storage.clearSession()
                    status = null
                    deviceKey = null
                }
            )
        }
    }
    }
}
`;

  const apiClientKt = `package com.kjvpn.client.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class KjvpnServerItem(
    val id: String,
    val name: String,
    val country: String
)

data class KjvpnServiceItem(
    val id: String,
    val name: String,
    val category: String
)

data class KjvpnClientPlan(
    val id: String,
    val name: String,
    val serviceName: String = "",
    val protocol: String = "vless",
    val quotaUsedGo: Double = 0.0,
    val quotaTotalGo: Double = 0.0,
    val unlimited: Boolean = false,
    val expirationDate: String = "—",
    val daysRemaining: Int = 0,
    val planDurationDays: Int = 30
)

data class KjvpnActivationResponse(
    val deviceKey: String,
    val clientName: String,
    val deviceId: String
)

data class KjvpnStatusResponse(
    val authorized: Boolean,
    val accountStatus: String = "actif",
    val clientName: String,
    val resellerName: String,
    val createdBy: String = "Super Admin",
    val deviceId: String,
    val quotaUsedGo: Double,
    val quotaTotalGo: Double,
    val expirationDate: String,
    val daysRemaining: Int,
    val planDurationDays: Int = 30,
    val elapsedDays: Int = 0,
    val whatsappUrl: String = "",
    val plans: List<KjvpnClientPlan> = emptyList(),
    val servers: List<KjvpnServerItem>,
    val services: List<KjvpnServiceItem>
)

/**
 * Client HTTP HTTPS-uniquement vers votre API Express KJVPN (/api/public/...).
 * Ne reçoit et n'expose aucun lien vless:// dans l'interface client.
 */
class KjvpnApiClient(private val baseUrl: String) {

    suspend fun activateToken(
        token: String,
        deviceName: String,
        deviceUid: String
    ): Result<KjvpnActivationResponse> =
        withContext(Dispatchers.IO) {
            runCatching {
                require(baseUrl.startsWith("https://")) {
                    "L'URL de l'API doit utiliser HTTPS."
                }
                val body = JSONObject()
                    .put("jeton", token)
                    .put("nom_appareil", deviceName)
                    .put("appareil_uid", deviceUid)
                val json = postJson("\${baseUrl.trimEnd('/')}/api/public/jetons/activer", body)
                if (!json.optBoolean("succes", false)) {
                    error(json.optString("erreur", "Activation refusée."))
                }
                val data = json.optJSONObject("donnees") ?: json
                KjvpnActivationResponse(
                    deviceKey = data.getString("cle_appareil"),
                    clientName = data.optJSONObject("client")?.optString("nom")
                        ?: data.optString("client_nom", "Client"),
                    deviceId = data.optJSONObject("appareil")?.optString("id")
                        ?: data.optString("appareil_id", token)
                )
            }
        }

    suspend fun fetchStatus(deviceKey: String): Result<KjvpnStatusResponse> =
        withContext(Dispatchers.IO) {
            runCatching {
                val json = postJson(
                    url = "\${baseUrl.trimEnd('/')}/api/public/appareil/statut",
                    body = JSONObject(),
                    bearerToken = deviceKey
                )
                if (!json.optBoolean("succes", false)) {
                    error(json.optString("erreur", "Impossible de vérifier l'abonnement."))
                }
                val srvArr = json.optJSONArray("serveurs")
                val servers = buildList {
                    if (srvArr != null) {
                        for (i in 0 until srvArr.length()) {
                            val s = srvArr.getJSONObject(i)
                            add(
                                KjvpnServerItem(
                                    id = s.optString("id"),
                                    name = s.optString("nom", "Serveur"),
                                    country = s.optString("pays", "")
                                )
                            )
                        }
                    }
                }
                val svcArr = json.optJSONArray("services") ?: json.optJSONArray("services_vpn")
                val services = buildList {
                    if (svcArr != null) {
                        for (i in 0 until svcArr.length()) {
                            val s = svcArr.getJSONObject(i)
                            add(
                                KjvpnServiceItem(
                                    id = s.optString("id"),
                                    name = s.optString("nom", "Service"),
                                    category = s.optString("categorie", s.optString("reseau_vise", "Général"))
                                )
                            )
                        }
                    }
                }
                val sub = json.optJSONObject("abonnement")
                val quotaRest = sub?.optDouble("quota_restant_go", 0.0) ?: 0.0
                val quotaTotal = sub?.optDouble("quota_total_go", quotaRest) ?: quotaRest
                val authorizedFlag = json.optBoolean("autorise", false)
                val rawStatus = sub?.optString("statut")
                    ?.takeIf { it.isNotBlank() }
                    ?: json.optString("statut").takeIf { it.isNotBlank() }
                    ?: if (authorizedFlag) "actif" else "suspendu"
                val daysRest = sub?.optInt("jours_restants", 0) ?: 0
                val planDays = sub?.optInt("duree_jours", 0)
                    ?.takeIf { it > 0 }
                    ?: sub?.optInt("plan_duration_days", 0)?.takeIf { it > 0 }
                    ?: daysRest.coerceAtLeast(30)
                val elapsed = sub?.optInt("jours_ecoules", -1)
                    ?.takeIf { it >= 0 }
                    ?: (planDays - daysRest).coerceIn(0, planDays)
                val reseller = json.optString("revendeur_nom")
                    .takeIf { it.isNotBlank() }
                    ?: "Super Admin"
                val createdBy = json.optString("cree_par")
                    .takeIf { it.isNotBlank() }
                    ?: json.optString("created_by_name").takeIf { it.isNotBlank() }
                    ?: reseller
                val whatsappUrl = json.optString("whatsapp_url")
                    .takeIf { it.isNotBlank() }
                    ?: json.optString("groupe_whatsapp").takeIf { it.isNotBlank() }
                    ?: ""
                val plansArr = json.optJSONArray("forfaits") ?: json.optJSONArray("plans") ?: json.optJSONArray("abonnements")
                val plans = buildList {
                    if (plansArr != null) {
                        for (i in 0 until plansArr.length()) {
                            val p = plansArr.getJSONObject(i)
                            val tot = p.optDouble("quota_total_go", p.optDouble("quotaTotalGo", 0.0))
                            val rst = p.optDouble("quota_restant_go", p.optDouble("quotaRestantGo", tot))
                            add(
                                KjvpnClientPlan(
                                    id = p.optString("id", "plan_" + i),
                                    name = p.optString("nom", p.optString("plan_nom", "Forfait KJVPN")),
                                    serviceName = p.optString("service_nom", ""),
                                    protocol = p.optString("protocole", "vless").lowercase(),
                                    quotaUsedGo = (tot - rst).coerceAtLeast(0.0),
                                    quotaTotalGo = tot,
                                    unlimited = p.optBoolean("illimite", false),
                                    expirationDate = p.optString("expiration", "—"),
                                    daysRemaining = p.optInt("jours_restants", daysRest),
                                    planDurationDays = p.optInt("duree_jours", 30).coerceAtLeast(1)
                                )
                            )
                        }
                    }
                }
                KjvpnStatusResponse(
                    authorized = authorizedFlag,
                    accountStatus = rawStatus.lowercase(),
                    clientName = json.optJSONObject("client")?.optString("nom")
                        ?: json.optString("client_nom", "Client"),
                    resellerName = reseller,
                    createdBy = createdBy,
                    deviceId = json.optString("appareil_id", "—"),
                    quotaUsedGo = (quotaTotal - quotaRest).coerceAtLeast(0.0),
                    quotaTotalGo = quotaTotal,
                    expirationDate = sub?.optString("expiration", "—") ?: "—",
                    daysRemaining = daysRest,
                    planDurationDays = planDays,
                    elapsedDays = elapsed,
                    whatsappUrl = whatsappUrl,
                    plans = plans,
                    servers = servers,
                    services = services
                )
            }
        }

    suspend fun redeemVoucher(deviceKey: String, code: String): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                val body = JSONObject().put("code", code.trim().uppercase())
                val json = postJson(
                    url = "\${baseUrl.trimEnd('/')}/api/public/vouchers/utiliser",
                    body = body,
                    bearerToken = deviceKey
                )
                if (!json.optBoolean("succes", false)) {
                    error(json.optString("erreur", "Voucher refusé."))
                }
                json.optString("message", "Abonnement prolongé.")
            }
        }

    suspend fun reportUsage(deviceKey: String, rxBytes: Long, txBytes: Long): Result<Double> =
        withContext(Dispatchers.IO) {
            runCatching {
                val body = JSONObject()
                    .put("octets_recus", rxBytes.coerceAtLeast(0L))
                    .put("octets_envoyes", txBytes.coerceAtLeast(0L))
                val json = postJson(
                    url = "\${baseUrl.trimEnd('/')}/api/public/appareil/conso",
                    body = body,
                    bearerToken = deviceKey
                )
                if (!json.optBoolean("succes", false)) {
                    error(json.optString("erreur", "Remontée de consommation refusée."))
                }
                json.optJSONObject("abonnement")?.optDouble("quota_restant_go", 0.0) ?: 0.0
            }
        }

    private fun postJson(
        url: String,
        body: JSONObject,
        bearerToken: String? = null
    ): JSONObject {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10_000
            readTimeout = 12_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            if (!bearerToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
        }
        try {
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val stream = if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            return JSONObject(text)
        } finally {
            conn.disconnect()
        }
    }
}
`;

  const sessionStorageKt = `package com.kjvpn.client.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Stockage sécurisé de la clé appareil (kjd_...) via Android Keystore / EncryptedSharedPreferences.
 * Les préférences non sensibles (langue, mode économie) restent stockées localement.
 */
class SessionStorage(private val context: Context) {

    private val securePrefs: SharedPreferences = runCatching {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "kjvpn_secure_session",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }.getOrElse {
        context.getSharedPreferences("kjvpn_secure_fallback", Context.MODE_PRIVATE)
    }

    private val uiPrefs: SharedPreferences =
        context.getSharedPreferences("kjvpn_ui_prefs", Context.MODE_PRIVATE)

    fun saveDeviceKey(key: String) = securePrefs.edit().putString("device_key", key).apply()
    fun loadDeviceKey(): String? = securePrefs.getString("device_key", null)

    fun saveClientMeta(clientName: String, resellerName: String, deviceId: String) {
        uiPrefs.edit()
            .putString("client_name", clientName)
            .putString("reseller_name", resellerName)
            .putString("device_id", deviceId)
            .apply()
    }

    fun getHardwareDeviceId(): String {
        val cached = uiPrefs.getString("hardware_device_uid", null)
        if (!cached.isNullOrBlank()) {
            if (cached.startsWith("KJV-")) {
                val upgraded = "KJVPN-" + cached.removePrefix("KJV-")
                uiPrefs.edit().putString("hardware_device_uid", upgraded).apply()
                return upgraded
            }
            return cached
        }
        val raw = runCatching {
            android.provider.Settings.Secure.getString(
                context.contentResolver,
                android.provider.Settings.Secure.ANDROID_ID
            )
        }.getOrNull().orEmpty()
        val seed = if (raw.isNotBlank() && raw != "9774d56d682e549c") raw else java.util.UUID.randomUUID().toString()
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(("kjvpn-device:" + seed).toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02X".format(it) }.take(12)
        val formatted = "KJVPN-\${hex.substring(0, 4)}-\${hex.substring(4, 8)}-\${hex.substring(8, 12)}"
        uiPrefs.edit().putString("hardware_device_uid", formatted).apply()
        return formatted
    }

    fun loadClientName(): String = uiPrefs.getString("client_name", "Client") ?: "Client"
    fun loadResellerName(): String = uiPrefs.getString("reseller_name", "KJVPN") ?: "KJVPN"
    fun loadDeviceId(): String = uiPrefs.getString("device_id", null) ?: getHardwareDeviceId()

    fun loadLanguage(): String = uiPrefs.getString("lang", "fr") ?: "fr"
    fun saveLanguage(lang: String) = uiPrefs.edit().putString("lang", lang).apply()

    fun loadAutoReconnect(): Boolean = uiPrefs.getBoolean("auto_reconnect", true)
    fun saveAutoReconnect(value: Boolean) = uiPrefs.edit().putBoolean("auto_reconnect", value).apply()

    fun loadSharePc(): Boolean = uiPrefs.getBoolean("share_pc", false)
    fun saveSharePc(value: Boolean) = uiPrefs.edit().putBoolean("share_pc", value).apply()

    fun loadEconomyMode(): Boolean = uiPrefs.getBoolean("economy_mode", false)
    fun saveEconomyMode(value: Boolean) = uiPrefs.edit().putBoolean("economy_mode", value).apply()

    fun loadAlertsEnabled(): Boolean = uiPrefs.getBoolean("alerts_enabled", true)
    fun saveAlertsEnabled(value: Boolean) = uiPrefs.edit().putBoolean("alerts_enabled", value).apply()

    fun saveConnectedSince(timestampMs: Long) = uiPrefs.edit().putLong("connected_since_ms", timestampMs).apply()
    fun loadConnectedSince(): Long = uiPrefs.getLong("connected_since_ms", 0L)

    fun saveSessionStartTraffic(rxBytes: Long, txBytes: Long) {
        uiPrefs.edit()
            .putLong("session_start_rx", rxBytes.coerceAtLeast(0L))
            .putLong("session_start_tx", txBytes.coerceAtLeast(0L))
            .apply()
    }

    fun loadSessionStartRx(): Long = uiPrefs.getLong("session_start_rx", 0L)
    fun loadSessionStartTx(): Long = uiPrefs.getLong("session_start_tx", 0L)

    fun appendLog(level: String, message: String) {
        appendLog(context, level, message)
    }

    fun loadLogs(): List<String> = loadLogs(context)

    fun clearLogs() {
        uiPrefs.edit().remove(KEY_ACTIVITY_LOGS).apply()
    }

    fun recordSession(record: KjvpnSessionRecord) {
        synchronized(LOG_LOCK) {
            val existing = runCatching { org.json.JSONArray(uiPrefs.getString(KEY_SESSIONS, "[]")) }
                .getOrDefault(org.json.JSONArray())
            val next = org.json.JSONArray()
            next.put(
                org.json.JSONObject()
                    .put("startMs", record.startMs)
                    .put("endMs", record.endMs)
                    .put("durationSec", record.durationSec)
                    .put("rxBytes", record.rxBytes)
                    .put("txBytes", record.txBytes)
                    .put("serverName", record.serverName)
            )
            val limit = minOf(existing.length(), 99)
            for (i in 0 until limit) {
                next.put(existing.getJSONObject(i))
            }
            uiPrefs.edit().putString(KEY_SESSIONS, next.toString()).apply()
        }
    }

    fun loadSessions(): List<KjvpnSessionRecord> {
        val raw = uiPrefs.getString(KEY_SESSIONS, "[]") ?: "[]"
        return runCatching {
            val arr = org.json.JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        KjvpnSessionRecord(
                            startMs = o.optLong("startMs", 0L),
                            endMs = o.optLong("endMs", 0L),
                            durationSec = o.optLong("durationSec", 0L),
                            rxBytes = o.optLong("rxBytes", 0L),
                            txBytes = o.optLong("txBytes", 0L),
                            serverName = o.optString("serverName", "Mode automatique")
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    fun clearSession() {
        securePrefs.edit().remove("device_key").apply()
        uiPrefs.edit()
            .putLong("connected_since_ms", 0L)
            .putLong("session_start_rx", 0L)
            .putLong("session_start_tx", 0L)
            .apply()
    }

    fun clearAll() {
        securePrefs.edit().clear().apply()
        uiPrefs.edit().clear().apply()
    }

    companion object {
        private val LOG_LOCK = Any()
        private const val KEY_ACTIVITY_LOGS = "activity_logs_json"
        private const val KEY_SESSIONS = "vpn_sessions_json"

        fun appendLog(context: Context, level: String, message: String) {
            synchronized(LOG_LOCK) {
                val prefs = context.getSharedPreferences("kjvpn_ui_prefs", Context.MODE_PRIVATE)
                val ts = java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.FRANCE).format(java.util.Date())
                val cleanMsg = message.replace("\\n", " ").take(240)
                val line = "[$ts] [$level] $cleanMsg"
                val existing = runCatching { org.json.JSONArray(prefs.getString(KEY_ACTIVITY_LOGS, "[]")) }
                    .getOrDefault(org.json.JSONArray())
                val next = org.json.JSONArray()
                next.put(line)
                val limit = minOf(existing.length(), 119)
                for (i in 0 until limit) {
                    next.put(existing.optString(i))
                }
                prefs.edit().putString(KEY_ACTIVITY_LOGS, next.toString()).apply()
            }
        }

        fun loadLogs(context: Context): List<String> {
            val prefs = context.getSharedPreferences("kjvpn_ui_prefs", Context.MODE_PRIVATE)
            val raw = prefs.getString(KEY_ACTIVITY_LOGS, "[]") ?: "[]"
            return runCatching {
                val arr = org.json.JSONArray(raw)
                buildList {
                    for (i in 0 until arr.length()) {
                        val s = arr.optString(i)
                        if (s.isNotBlank()) add(s)
                    }
                }
            }.getOrDefault(emptyList())
        }
    }
}

data class KjvpnSessionRecord(
    val startMs: Long,
    val endMs: Long,
    val durationSec: Long,
    val rxBytes: Long,
    val txBytes: Long,
    val serverName: String
)
`;

  const tileServiceKt = `package com.kjvpn.client.service

import android.content.Intent
import android.net.VpnService
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.content.ContextCompat
import com.kjvpn.client.MainActivity

/**
 * Tuile rapide Android (Quick Settings) pour connecter ou couper KJVPN en 1 geste.
 */
class KjvpnTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        refreshTile()
    }

    override fun onClick() {
        super.onClick()
        if (VlessVpnService.isServiceRunning) {
            startService(Intent(this, VlessVpnService::class.java).apply {
                action = VlessVpnService.ACTION_STOP
            })
        } else {
            val prepare = VpnService.prepare(this)
            if (prepare != null) {
                startActivityAndCollapse(
                    Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } else {
                ContextCompat.startForegroundService(
                    this,
                    Intent(this, VlessVpnService::class.java).apply {
                        action = VlessVpnService.ACTION_START
                    }
                )
            }
        }
        refreshTile()
    }

    private fun refreshTile() {
        val tile = qsTile ?: return
        val active = VlessVpnService.isServiceRunning
        tile.state = if (active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.label = if (active) "KJVPN actif" else "KJVPN"
        tile.updateTile()
    }
}
`;

  const screensKt = `package com.kjvpn.client.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import com.kjvpn.client.data.KjvpnClientPlan
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Chat
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.PowerSettingsNew
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kjvpn.client.R
import com.kjvpn.client.data.KjvpnServerItem
import com.kjvpn.client.data.KjvpnServiceItem
import com.kjvpn.client.data.KjvpnSessionRecord
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlinx.coroutines.delay

private val BgCanvas = Color(0xFF0B0F14)
private val CardBg = Color(0xFF121821)
private val SurfaceAlt = Color(0xFF0D1219)
private val BorderCol = Color(0xFF1E293B)
private val Emerald = Color(0xFF10B981)
private val EmeraldBright = Color(0xFF34D399)
private val EmeraldDeep = Color(0xFF059669)
private val CyanAccent = Color(0xFF22D3EE)
private val EmeraldInk = Color(0xFF04130E)
private val Danger = Color(0xFFFCA5A5)
private val TextPrimary = Color(0xFFF1F5F9)
private val TextMuted = Color(0xFF94A3B8)

@Composable
fun KjvpnSplashScreen(onFinished: () -> Unit) {
    var progress by remember { mutableStateOf(0f) }
    val statusText = when {
        progress < 0.35f -> "Initialisation…"
        progress < 0.72f -> "Vérification de l’appareil…"
        else -> "Sécurisation de la connexion…"
    }

    LaunchedEffect(Unit) {
        val steps = 25
        for (i in 1..steps) {
            progress = i / steps.toFloat()
            delay(32)
        }
        delay(100)
        onFinished()
    }

    val spin = rememberInfiniteTransition(label = "kjvpn_splash_spin")
    val angle by spin.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(2200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "arc_angle"
    )
    val counterAngle by spin.animateFloat(
        initialValue = 360f,
        targetValue = 0f,
        animationSpec = infiniteRepeatable(
            animation = tween(5500, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "counter_arc"
    )
    val sonar1 by spin.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(2400, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "sonar1"
    )
    val sonar2 by spin.animateFloat(
        initialValue = 0.5f,
        targetValue = 1.5f,
        animationSpec = infiniteRepeatable(
            animation = tween(2400, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "sonar2"
    )
    val scanPos by spin.animateFloat(
        initialValue = -0.2f,
        targetValue = 1.2f,
        animationSpec = infiniteRepeatable(
            animation = tween(3400, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "scan_wave"
    )
    val breathe by spin.animateFloat(
        initialValue = 0.94f,
        targetValue = 1.05f,
        animationSpec = infiniteRepeatable(
            animation = tween(1600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "logo_breathe"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF07161B), BgCanvas, Color(0xFF061318))
                )
            )
    ) {
        // Visible geometric pattern + ambient aurora + vertical scan wave
        Canvas(modifier = Modifier.fillMaxSize()) {
            // Breathing radial glows
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Emerald.copy(alpha = 0.24f), Color.Transparent),
                    center = Offset(size.width * 0.2f, size.height * 0.16f),
                    radius = size.width * 0.65f
                ),
                radius = size.width * 0.65f,
                center = Offset(size.width * 0.2f, size.height * 0.16f)
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(CyanAccent.copy(alpha = 0.18f), Color.Transparent),
                    center = Offset(size.width * 0.85f, size.height * 0.84f),
                    radius = size.width * 0.65f
                ),
                radius = size.width * 0.65f,
                center = Offset(size.width * 0.85f, size.height * 0.84f)
            )

            // Geometric ring & node mesh
            val step = 50.dp.toPx()
            val cols = (size.width / step).toInt() + 1
            val rows = (size.height / step).toInt() + 1
            for (r in 0..rows) {
                for (c in 0..cols) {
                    val cx = c * step + (if (r % 2 == 0) 0f else step / 2f)
                    val cy = r * step
                    val active = (r + c) % 3 == 0
                    drawCircle(
                        color = (if (active) EmeraldBright else CyanAccent).copy(alpha = if (active) 0.26f else 0.11f),
                        radius = if (active) 2.6.dp.toPx() else 1.5.dp.toPx(),
                        center = Offset(cx, cy)
                    )
                    if ((r + c) % 4 == 0) {
                        drawCircle(
                            color = Emerald.copy(alpha = 0.15f),
                            radius = 12.dp.toPx(),
                            center = Offset(cx, cy),
                            style = Stroke(width = 1.dp.toPx())
                        )
                    }
                }
            }

            // Moving vertical emerald/cyan scan band
            val bandH = 110.dp.toPx()
            val bandY = scanPos * size.height
            drawRect(
                brush = Brush.verticalGradient(
                    colors = listOf(Color.Transparent, EmeraldBright.copy(alpha = 0.16f), CyanAccent.copy(alpha = 0.08f), Color.Transparent),
                    startY = bandY - bandH / 2f,
                    endY = bandY + bandH / 2f
                ),
                topLeft = Offset(0f, bandY - bandH / 2f),
                size = Size(size.width, bandH)
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 32.dp, vertical = 48.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            // Sonar pulses + radial tick dial + dual counter-rotating arcs
            Box(
                modifier = Modifier.size(236.dp),
                contentAlignment = Alignment.Center
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    val outerR = size.minDimension / 2f - 10.dp.toPx()
                    val innerR = outerR - 14.dp.toPx()

                    // Two expanding sonar pulse rings
                    val s2 = sonar2 % 1f
                    drawCircle(
                        color = EmeraldBright.copy(alpha = (1f - sonar1) * 0.42f),
                        radius = (56.dp.toPx() + sonar1 * 64.dp.toPx()),
                        center = center,
                        style = Stroke(width = 2.dp.toPx())
                    )
                    drawCircle(
                        color = CyanAccent.copy(alpha = (1f - s2) * 0.36f),
                        radius = (56.dp.toPx() + s2 * 64.dp.toPx()),
                        center = center,
                        style = Stroke(width = 1.6.dp.toPx())
                    )

                    // 60 radial graduation ticks
                    for (i in 0 until 60) {
                        val rad = Math.toRadians((i * 6).toDouble())
                        val major = i % 5 == 0
                        val startR = if (major) innerR - 4.dp.toPx() else innerR + 2.dp.toPx()
                        val endR = outerR
                        drawLine(
                            color = (if (major) EmeraldBright else CyanAccent).copy(alpha = if (major) 0.72f else 0.30f),
                            start = Offset(
                                center.x + (startR * cos(rad)).toFloat(),
                                center.y + (startR * sin(rad)).toFloat()
                            ),
                            end = Offset(
                                center.x + (endR * cos(rad)).toFloat(),
                                center.y + (endR * sin(rad)).toFloat()
                            ),
                            strokeWidth = if (major) 1.9.dp.toPx() else 1.1.dp.toPx(),
                            cap = StrokeCap.Round
                        )
                    }

                    // Counter-rotating dashed cyan inner ring
                    val dashR = innerR - 22.dp.toPx()
                    drawArc(
                        color = CyanAccent.copy(alpha = 0.62f),
                        startAngle = counterAngle,
                        sweepAngle = 360f,
                        useCenter = false,
                        topLeft = Offset(center.x - dashR, center.y - dashR),
                        size = Size(dashR * 2f, dashR * 2f),
                        style = Stroke(
                            width = 1.6.dp.toPx(),
                            cap = StrokeCap.Round,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 16f), 0f)
                        )
                    )

                    // Faint base ring
                    val arcR = innerR - 14.dp.toPx()
                    drawCircle(
                        color = BorderCol.copy(alpha = 0.9f),
                        radius = arcR,
                        center = center,
                        style = Stroke(width = 1.5.dp.toPx())
                    )

                    // Sweeping progress arc
                    val sweep = 148f
                    drawArc(
                        brush = Brush.sweepGradient(
                            colors = listOf(
                                Emerald.copy(alpha = 0.08f),
                                Emerald,
                                EmeraldBright
                            ),
                            center = center
                        ),
                        startAngle = angle,
                        sweepAngle = sweep,
                        useCenter = false,
                        topLeft = Offset(center.x - arcR, center.y - arcR),
                        size = Size(arcR * 2f, arcR * 2f),
                        style = Stroke(width = 3.5.dp.toPx(), cap = StrokeCap.Round)
                    )

                    // Glowing tip dot
                    val tipRad = (angle + sweep) * PI / 180.0
                    val tip = Offset(
                        center.x + (arcR * cos(tipRad)).toFloat(),
                        center.y + (arcR * sin(tipRad)).toFloat()
                    )
                    drawCircle(color = EmeraldBright.copy(alpha = 0.45f), radius = 10.dp.toPx(), center = tip)
                    drawCircle(color = TextPrimary, radius = 3.8.dp.toPx(), center = tip)
                }

                Box(
                    modifier = Modifier
                        .size(84.dp)
                        .scale(breathe)
                        .clip(RoundedCornerShape(22.dp))
                        .border(2.dp, EmeraldBright.copy(alpha = 0.72f), RoundedCornerShape(22.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.kjvpn_logo),
                        contentDescription = "KJVPN",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
            }

            Spacer(Modifier.height(28.dp))

            Text(
                text = "K  J  V  P  N",
                color = TextPrimary,
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 4.sp
            )

            Spacer(Modifier.height(22.dp))

            Box(
                modifier = Modifier
                    .fillMaxWidth(0.68f)
                    .height(3.dp)
                    .clip(CircleShape)
                    .background(BorderCol)
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(progress.coerceIn(0.04f, 1f))
                        .height(3.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.horizontalGradient(listOf(EmeraldDeep, EmeraldBright))
                        )
                )
            }

            Spacer(Modifier.height(14.dp))

            Text(
                text = statusText,
                color = TextMuted,
                fontSize = 13.sp,
                textAlign = TextAlign.Center
            )
        }

        // Bottom version badge
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 28.dp)
                .clip(CircleShape)
                .background(CardBg.copy(alpha = 0.85f))
                .border(1.dp, BorderCol, CircleShape)
                .padding(horizontal = 16.dp, vertical = 7.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(EmeraldBright)
                )
                Text(
                    text = "KJVPN  ·  v1.0",
                    color = TextMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 1.2.sp
                )
            }
        }
    }
}

@Composable
fun KjvpnAnimatedBackdrop(modifier: Modifier = Modifier) {
    val motion = rememberInfiniteTransition(label = "kjvpn_constellation")
    val drift by motion.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(7500, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "drift"
    )
    val packet by motion.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(3200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "packet"
    )
    val pulse by motion.animateFloat(
        initialValue = 0.55f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1800, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )
    val scan by motion.animateFloat(
        initialValue = -0.15f,
        targetValue = 1.15f,
        animationSpec = infiniteRepeatable(
            animation = tween(4800, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "backdrop_scan"
    )

    Canvas(modifier = modifier.fillMaxSize()) {
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Emerald.copy(alpha = 0.28f), Color.Transparent),
                center = Offset(size.width * 0.86f, size.height * 0.12f),
                radius = size.width * 0.65f
            ),
            radius = size.width * 0.65f,
            center = Offset(size.width * 0.86f, size.height * 0.12f)
        )
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(CyanAccent.copy(alpha = 0.22f), Color.Transparent),
                center = Offset(size.width * 0.12f, size.height * 0.78f),
                radius = size.width * 0.65f
            ),
            radius = size.width * 0.65f,
            center = Offset(size.width * 0.12f, size.height * 0.78f)
        )
        val bandH = 110.dp.toPx()
        val bandY = scan * size.height
        drawRect(
            brush = Brush.verticalGradient(
                colors = listOf(Color.Transparent, EmeraldBright.copy(alpha = 0.08f), CyanAccent.copy(alpha = 0.05f), Color.Transparent),
                startY = bandY - bandH / 2f,
                endY = bandY + bandH / 2f
            ),
            topLeft = Offset(0f, bandY - bandH / 2f),
            size = Size(size.width, bandH)
        )

        val baseNodes = listOf(
            Offset(0.09f, 0.10f),
            Offset(0.30f, 0.22f),
            Offset(0.87f, 0.08f),
            Offset(0.69f, 0.24f),
            Offset(0.91f, 0.41f),
            Offset(0.12f, 0.45f),
            Offset(0.50f, 0.56f),
            Offset(0.80f, 0.66f),
            Offset(0.08f, 0.73f),
            Offset(0.34f, 0.86f),
            Offset(0.90f, 0.89f)
        )
        val pts = baseNodes.mapIndexed { idx, p ->
            val dx = (if (idx % 2 == 0) 1f else -1f) * 0.042f * drift
            val dy = (if (idx % 3 == 0) 1f else -1f) * 0.032f * drift
            Offset((p.x + dx) * size.width, (p.y + dy) * size.height)
        }
        val links = listOf(
            0 to 1, 2 to 3, 1 to 3, 3 to 4, 1 to 5, 5 to 6,
            4 to 7, 6 to 7, 5 to 8, 8 to 9, 7 to 10, 9 to 10
        )
        links.forEachIndexed { idx, (a, b) ->
            val lineColor = if (idx % 2 == 0) EmeraldBright else CyanAccent
            drawLine(
                color = lineColor.copy(alpha = 0.28f),
                start = pts[a],
                end = pts[b],
                strokeWidth = 1.3.dp.toPx()
            )
            val t = (packet + idx * 0.21f) % 1f
            val px = pts[a].x + (pts[b].x - pts[a].x) * t
            val py = pts[a].y + (pts[b].y - pts[a].y) * t
            drawCircle(color = lineColor.copy(alpha = 0.42f), radius = 6.dp.toPx(), center = Offset(px, py))
            drawCircle(color = TextPrimary.copy(alpha = 0.92f), radius = 2.4.dp.toPx(), center = Offset(px, py))
        }
        pts.forEachIndexed { idx, pt ->
            val nodeColor = if (idx % 2 == 0) EmeraldBright else CyanAccent
            drawCircle(color = nodeColor.copy(alpha = 0.24f * pulse), radius = 10.dp.toPx(), center = pt)
            drawCircle(color = nodeColor.copy(alpha = 0.85f), radius = 3.dp.toPx(), center = pt)
        }
    }
}

@Composable
fun ActivationScreen(
    deviceUid: String,
    isLoading: Boolean,
    errorMessage: String?,
    onActivate: (String) -> Unit
) {
    var tokenInput by remember { mutableStateOf("") }
    var copied by remember { mutableStateOf(false) }
    var visible by remember { mutableStateOf(false) }
    val clipboard = LocalClipboardManager.current

    LaunchedEffect(Unit) { visible = true }
    LaunchedEffect(copied) {
        if (copied) {
            delay(2000)
            copied = false
        }
    }

    val motion = rememberInfiniteTransition(label = "kjvpn_activation_logo")
    val breathe by motion.animateFloat(
        initialValue = 0.96f,
        targetValue = 1.05f,
        animationSpec = infiniteRepeatable(
            animation = tween(2200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "logo_breathe"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF07191E), Color(0xFF0A1118), Color(0xFF061217))
                )
            )
    ) {
        KjvpnAnimatedBackdrop()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            // Top Brand Header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .border(1.dp, EmeraldBright.copy(alpha = 0.55f), RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.kjvpn_logo),
                        contentDescription = "KJVPN",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                Text(
                    "K J V P N",
                    color = TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 2.5.sp
                )
            }

            // Rounded Emblem Badge
            Box(
                modifier = Modifier
                    .size(68.dp)
                    .scale(breathe)
                    .clip(RoundedCornerShape(18.dp))
                    .border(2.dp, EmeraldBright.copy(alpha = 0.65f), RoundedCornerShape(18.dp)),
                contentAlignment = Alignment.Center
            ) {
                Image(
                    painter = painterResource(id = R.drawable.kjvpn_logo),
                    contentDescription = "KJVPN",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }

            AnimatedVisibility(
                visible = visible,
                enter = fadeIn(tween(420)) + slideInVertically(tween(420)) { it / 4 }
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        "Activez votre accès",
                        color = TextPrimary,
                        fontSize = 28.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Text(
                        "Collez le jeton reçu de votre revendeur pour commencer.",
                        color = TextMuted,
                        fontSize = 13.sp,
                        lineHeight = 19.sp
                    )
                }
            }

            // Token Input + Gradient Activate Button
            AnimatedVisibility(
                visible = visible,
                enter = fadeIn(tween(480, delayMillis = 100)) + slideInVertically(tween(480, delayMillis = 100)) { it / 4 }
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(
                        value = tokenInput,
                        onValueChange = { tokenInput = it },
                        placeholder = {
                            Text(
                                "KJVPN-USER-XXXX-XXXX",
                                color = TextMuted.copy(alpha = 0.65f),
                                fontFamily = FontFamily.Monospace
                            )
                        },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (errorMessage != null) {
                        Text(errorMessage, color = Danger, fontSize = 12.sp)
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(
                                Brush.horizontalGradient(
                                    colors = listOf(EmeraldBright, Emerald, EmeraldDeep)
                                )
                            )
                    ) {
                        Button(
                            onClick = { onActivate(tokenInput) },
                            enabled = !isLoading,
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color.Transparent,
                                contentColor = EmeraldInk,
                                disabledContainerColor = Color.Transparent
                            ),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            if (isLoading) {
                                CircularProgressIndicator(
                                    color = EmeraldInk,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(Modifier.size(8.dp))
                            }
                            Text(
                                if (isLoading) "Activation…" else "Activer",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }

            // 3-step How It Works guide
            AnimatedVisibility(
                visible = visible,
                enter = fadeIn(tween(520, delayMillis = 180)) + slideInVertically(tween(520, delayMillis = 180)) { it / 4 }
            ) {
                Column(
                    modifier = Modifier.padding(top = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        "COMMENT ÇA MARCHE",
                        color = TextMuted,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 1.5.sp
                    )
                    listOf(
                        "1" to "Copiez l’identifiant de votre appareil ci-dessous",
                        "2" to "Envoyez-le à votre revendeur",
                        "3" to "Collez le jeton reçu, puis touchez Activer"
                    ).forEach { (num, label) ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .clip(CircleShape)
                                    .background(Emerald.copy(alpha = 0.08f))
                                    .border(1.dp, Emerald.copy(alpha = 0.45f), CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(num, color = EmeraldBright, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                            Text(label, color = TextMuted, fontSize = 13.sp)
                        }
                    }
                }
            }

            Spacer(Modifier.height(4.dp))

            // Bottom Unique Device ID Card + Copy Button
            AnimatedVisibility(
                visible = visible,
                enter = fadeIn(tween(560, delayMillis = 260)) + slideInVertically(tween(560, delayMillis = 260)) { it / 4 }
            ) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.92f)),
                    border = BorderStroke(1.dp, Emerald.copy(alpha = 0.3f))
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                "IDENTIFIANT DE VOTRE APPAREIL",
                                color = TextMuted,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                letterSpacing = 1.sp
                            )
                            Text(
                                text = deviceUid,
                                color = TextPrimary,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp
                            )
                        }
                        OutlinedButton(
                            onClick = {
                                clipboard.setText(AnnotatedString(deviceUid))
                                copied = true
                            },
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, Emerald.copy(alpha = 0.55f))
                        ) {
                            Icon(
                                imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                contentDescription = "Copier",
                                tint = EmeraldBright,
                                modifier = Modifier.size(15.dp)
                            )
                            Spacer(Modifier.size(5.dp))
                            Text(
                                text = if (copied) "Copié" else "Copier",
                                color = EmeraldBright,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun formatDuration(sec: Long): String {
    val h = sec / 3600L
    val m = (sec % 3600L) / 60L
    val s = sec % 60L
    return String.format("%02d:%02d:%02d", h, m, s)
}

private fun formatBytesRate(bytesPerSec: Long): String {
    return when {
        bytesPerSec >= 1_048_576L -> String.format("%.2f Mo/s", bytesPerSec / 1_048_576.0)
        bytesPerSec >= 1024L -> String.format("%.1f Ko/s", bytesPerSec / 1024.0)
        else -> "$bytesPerSec o/s"
    }
}

private fun formatBytesTotal(bytes: Long): String {
    return when {
        bytes >= 1_073_741_824L -> String.format("%.2f Go", bytes / 1_073_741_824.0)
        bytes >= 1_048_576L -> String.format("%.1f Mo", bytes / 1_048_576.0)
        bytes >= 1024L -> String.format("%.0f Ko", bytes / 1024.0)
        else -> "$bytes o"
    }
}

@Composable
fun HomeScreen(
    modifier: Modifier = Modifier,
    clientName: String,
    resellerName: String,
    accountStatus: String = "actif",
    planDurationDays: Int = 30,
    elapsedDays: Int = 0,
    deviceId: String,
    quotaUsedGo: Double,
    quotaTotalGo: Double,
    expirationLabel: String,
    daysLeft: Int,
    plans: List<KjvpnClientPlan> = emptyList(),
    selectedPlanId: String = "",
    servers: List<KjvpnServerItem>,
    selectedServerName: String,
    isConnected: Boolean,
    connectedSinceMs: Long = 0L,
    vpnError: String? = null,
    isSyncing: Boolean,
    isFr: Boolean,
    activityLogs: List<String> = emptyList(),
    whatsappUrl: String = "",
    onToggleConnection: () -> Unit,
    onSelectPlan: (KjvpnClientPlan) -> Unit = {},
    onSelectServer: (String) -> Unit,
    onRefresh: () -> Unit,
    onClearLogs: () -> Unit = {},
    onShareLogs: () -> Unit = {},
    onOpenWhatsapp: (String) -> Unit = {},
    onOpenMedia: () -> Unit,
    onOpenProfile: () -> Unit
) {
    val clipboard = LocalClipboardManager.current
    var showLogs by remember { mutableStateOf(true) }
    var copiedLogs by remember { mutableStateOf(false) }
    var copiedDeviceId by remember { mutableStateOf(false) }
    val remaining = (quotaTotalGo - quotaUsedGo).coerceAtLeast(0.0)
    val pct = if (quotaTotalGo > 0) (quotaUsedGo / quotaTotalGo).toFloat().coerceIn(0f, 1f) else 0f
    val elapsedRatio = if (planDurationDays > 0) (elapsedDays.toFloat() / planDurationDays.toFloat()).coerceIn(0f, 1f) else 0f
    val isSuspended = accountStatus.lowercase().contains("suspend")
    val isExpired = accountStatus.lowercase().contains("expir")
    val statusBadgeText = when {
        isSyncing -> "…"
        isSuspended -> if (isFr) "Suspendu" else "Suspended"
        isExpired -> if (isFr) "Expiré" else "Expired"
        else -> if (isFr) "Actif" else "Active"
    }
    val statusBadgeColor = when {
        isSuspended || isExpired -> Color(0xFFEF4444)
        else -> Emerald
    }

    var elapsedSeconds by remember { mutableStateOf(0L) }
    var rxSpeedBps by remember { mutableStateOf(0L) }
    var txSpeedBps by remember { mutableStateOf(0L) }
    var sessionRxBytes by remember { mutableStateOf(0L) }
    var sessionTxBytes by remember { mutableStateOf(0L) }

    LaunchedEffect(isConnected, connectedSinceMs) {
        if (!isConnected) {
            elapsedSeconds = 0L
            rxSpeedBps = 0L
            txSpeedBps = 0L
            sessionRxBytes = 0L
            sessionTxBytes = 0L
            return@LaunchedEffect
        }
        val startMs = if (connectedSinceMs > 0L) connectedSinceMs else System.currentTimeMillis()
        var startRx = android.net.TrafficStats.getTotalRxBytes().coerceAtLeast(0L)
        var startTx = android.net.TrafficStats.getTotalTxBytes().coerceAtLeast(0L)
        var prevRx = startRx
        var prevTx = startTx
        while (isConnected) {
            elapsedSeconds = ((System.currentTimeMillis() - startMs) / 1000L).coerceAtLeast(0L)
            val nowRx = android.net.TrafficStats.getTotalRxBytes().coerceAtLeast(0L)
            val nowTx = android.net.TrafficStats.getTotalTxBytes().coerceAtLeast(0L)
            if (startRx == 0L && nowRx > 0L) startRx = nowRx
            if (startTx == 0L && nowTx > 0L) startTx = nowTx
            rxSpeedBps = (nowRx - prevRx).coerceAtLeast(0L)
            txSpeedBps = (nowTx - prevTx).coerceAtLeast(0L)
            sessionRxBytes = (nowRx - startRx).coerceAtLeast(0L)
            sessionTxBytes = (nowTx - startTx).coerceAtLeast(0L)
            prevRx = nowRx
            prevTx = nowTx
            delay(1000L)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .border(1.dp, EmeraldBright.copy(alpha = 0.55f), RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.kjvpn_logo),
                        contentDescription = "KJVPN",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                Text("KJVPN", color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
            }
            Row {
                IconButton(onClick = onRefresh) {
                    Icon(Icons.Rounded.Notifications, contentDescription = "Alertes", tint = TextPrimary)
                }
                IconButton(onClick = onOpenProfile) {
                    Icon(Icons.Rounded.Settings, contentDescription = "Profil", tint = TextPrimary)
                }
            }
        }

        // Greeting
        Column {
            Text(if (isFr) "Bonjour" else "Hello", color = TextMuted, fontSize = 12.sp)
            Text(clientName, color = TextPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        }

        // Services shortcut
        Card(
            onClick = onOpenMedia,
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text(if (isFr) "Services KJVPN" else "KJVPN Services", color = TextPrimary, fontWeight = FontWeight.SemiBold)
                Text(
                    if (isFr) "Streaming, médias et services inclus." else "Streaming, media and included services.",
                    color = TextMuted,
                    fontSize = 12.sp
                )
            }
        }

        // Central Animated Radar Power Button
        val powerAnim = rememberInfiniteTransition(label = "kjvpn_power_anim")
        val orbit by powerAnim.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(
                animation = tween(if (isConnected) 6000 else 16000, easing = LinearEasing),
                repeatMode = RepeatMode.Restart
            ),
            label = "orbit"
        )
        val sonar by powerAnim.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(2200, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Restart
            ),
            label = "power_sonar"
        )
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier.size(214.dp),
                contentAlignment = Alignment.Center
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    if (isConnected) {
                        drawCircle(
                            color = EmeraldBright.copy(alpha = (1f - sonar) * 0.48f),
                            radius = 66.dp.toPx() + sonar * 42.dp.toPx(),
                            center = center,
                            style = Stroke(width = 2.dp.toPx())
                        )
                    }
                    val dotCount = 56
                    val ringR = size.minDimension / 2f - 10.dp.toPx()
                    for (i in 0 until dotCount) {
                        val deg = (i * (360f / dotCount)) + orbit
                        val rad = Math.toRadians(deg.toDouble())
                        val major = i % 4 == 0
                        val dotColor = if (isConnected) {
                            if (i % 2 == 0) EmeraldBright else CyanAccent
                        } else {
                            Color(0xFF475569)
                        }
                        drawCircle(
                            color = dotColor.copy(alpha = if (isConnected) (0.4f + (i % 8) / 8f * 0.55f) else 0.7f),
                            radius = if (major) 2.5.dp.toPx() else 1.5.dp.toPx(),
                            center = Offset(
                                center.x + (ringR * cos(rad)).toFloat(),
                                center.y + (ringR * sin(rad)).toFloat()
                            )
                        )
                    }
                }
                OutlinedButton(
                    onClick = onToggleConnection,
                    shape = CircleShape,
                    border = BorderStroke(2.dp, if (isConnected) EmeraldBright else BorderCol),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = if (isConnected) Emerald.copy(alpha = 0.16f) else CardBg.copy(alpha = 0.82f),
                        contentColor = if (isConnected) EmeraldBright else TextPrimary
                    ),
                    modifier = Modifier.size(138.dp)
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.Rounded.PowerSettingsNew, contentDescription = null, modifier = Modifier.size(42.dp))
                        if (isConnected) {
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = formatDuration(elapsedSeconds),
                                color = EmeraldBright,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                }
            }
            Text(
                text = if (isConnected) {
                    if (isFr) "Protection active" else "Protection active"
                } else {
                    if (isFr) "Protection inactive" else "Protection inactive"
                },
                color = if (isConnected) EmeraldBright else TextPrimary,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )
            if (!isConnected && !vpnError.isNullOrBlank()) {
                Card(
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(containerColor = Color(0xFF2B1215).copy(alpha = 0.9f)),
                    border = BorderStroke(1.dp, Color(0xFFEF4444).copy(alpha = 0.5f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Erreur VPN : $vpnError",
                        color = Color(0xFFFCA5A5),
                        fontSize = 12.sp,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
            // Live Connection Timer + RX/TX Traffic Card
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                border = BorderStroke(1.dp, if (isConnected) Emerald.copy(alpha = 0.45f) else BorderCol),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(horizontalAlignment = Alignment.Start) {
                        Text(
                            text = if (isFr) "Durée" else "Duration",
                            color = TextMuted,
                            fontSize = 10.sp
                        )
                        Text(
                            text = if (isConnected) formatDuration(elapsedSeconds) else "00:00:00",
                            color = if (isConnected) TextPrimary else TextMuted,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = "↓ Reçus",
                            color = TextMuted,
                            fontSize = 10.sp
                        )
                        Text(
                            text = if (isConnected) formatBytesRate(rxSpeedBps) else "0 o/s",
                            color = if (isConnected) EmeraldBright else TextMuted,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                        if (isConnected) {
                            Text(
                                text = formatBytesTotal(sessionRxBytes),
                                color = TextMuted,
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = "↑ Envoyés",
                            color = TextMuted,
                            fontSize = 10.sp
                        )
                        Text(
                            text = if (isConnected) formatBytesRate(txSpeedBps) else "0 o/s",
                            color = if (isConnected) CyanAccent else TextMuted,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                        if (isConnected) {
                            Text(
                                text = formatBytesTotal(sessionTxBytes),
                                color = TextMuted,
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                }
            }
            Button(
                onClick = onToggleConnection,
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isConnected) Color(0xFFDC2626) else Emerald,
                    contentColor = if (isConnected) Color.White else EmeraldInk
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
            ) {
                Text(
                    if (isConnected) {
                        if (isFr) "Se déconnecter" else "Disconnect"
                    } else {
                        if (isFr) "Se connecter" else "Connect"
                    },
                    fontWeight = FontWeight.SemiBold
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = {
                        val next = if (selectedServerName == "Mode automatique" && servers.isNotEmpty()) {
                            servers.first().name
                        } else {
                            "Mode automatique"
                        }
                        onSelectServer(next)
                    },
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, BorderCol),
                    modifier = Modifier.weight(1f)
                ) {
                    Text(selectedServerName, color = TextPrimary, fontSize = 12.sp, maxLines = 1)
                }
                OutlinedButton(
                    onClick = onRefresh,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, BorderCol)
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = null, tint = Emerald, modifier = Modifier.size(16.dp))
                }
            }
        }

        // Animated Multi-Plan Selector (switch e.g. Pass MTN Flash 700 Mo vs VLESS Orange)
        if (plans.isNotEmpty()) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                border = BorderStroke(1.dp, BorderCol),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            if (isFr) "Choisir mon forfait" else "Choose my plan",
                            color = TextPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            "\${plans.size} " + (if (plans.size > 1) (if (isFr) "actifs" else "active") else (if (isFr) "actif" else "active")),
                            color = TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    plans.forEach { plan ->
                        val isSelected = plan.id == selectedPlanId
                        val bgColor by animateColorAsState(
                            targetValue = if (isSelected) Emerald.copy(alpha = 0.14f) else Color(0xFF0D1219),
                            animationSpec = tween(260),
                            label = "planBg"
                        )
                        val strokeColor by animateColorAsState(
                            targetValue = if (isSelected) Emerald.copy(alpha = 0.65f) else BorderCol,
                            animationSpec = tween(260),
                            label = "planBorder"
                        )
                        val remGo = (plan.quotaTotalGo - plan.quotaUsedGo).coerceAtLeast(0.0)
                        val remLabel = when {
                            plan.unlimited -> if (isFr) "Illimité" else "Unlimited"
                            remGo < 1.0 -> String.format("%.0f Mo", remGo * 1024.0)
                            else -> String.format("%.2f Go", remGo)
                        }
                        val badgeLabel = when (plan.protocol) {
                            "payload" -> "PAYLOAD"
                            "udp" -> "UDP"
                            "ssh" -> "SSH"
                            else -> "VLESS"
                        }
                        val badgeColor = when (plan.protocol) {
                            "payload" -> Color(0xFFF59E0B)
                            "udp" -> Color(0xFF38BDF8)
                            "ssh" -> Color(0xFFC084FC)
                            else -> Emerald
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(bgColor)
                                .border(1.dp, strokeColor, RoundedCornerShape(10.dp))
                                .clickable { onSelectPlan(plan) }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    plan.name,
                                    color = TextPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1
                                )
                                Text(
                                    "$remLabel restants · \${plan.daysRemaining} j",
                                    color = TextMuted,
                                    fontSize = 11.sp
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(badgeColor.copy(alpha = 0.14f))
                                    .border(1.dp, badgeColor.copy(alpha = 0.4f), RoundedCornerShape(6.dp))
                                    .padding(horizontal = 7.dp, vertical = 3.dp)
                            ) {
                                Text(badgeLabel, color = badgeColor, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }

        // Quota Card
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (isFr) "Quota du forfait" else "Plan quota", color = TextMuted, fontSize = 12.sp)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(String.format("%.2f Go", remaining), color = TextPrimary, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                        Text(if (isFr) "restant" else "remaining", color = Emerald, fontSize = 12.sp)
                    }
                    Box(contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(
                            progress = { pct },
                            color = Emerald,
                            trackColor = BorderCol,
                            modifier = Modifier.size(64.dp),
                            strokeWidth = 6.dp
                        )
                        Text("\${(pct * 100).toInt()} %", color = TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
                LinearProgressIndicator(
                    progress = { pct },
                    color = Emerald,
                    trackColor = BorderCol,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("\${String.format("%.2f Go", quotaUsedGo)} / \${String.format("%.2f Go", quotaTotalGo)}", color = TextMuted, fontSize = 12.sp)
                    Text(expirationLabel, color = TextPrimary, fontSize = 12.sp)
                }
            }
        }

        // Subscription Card (Complete client metadata)
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(if (isFr) "Mon abonnement" else "My subscription", color = TextMuted, fontSize = 12.sp)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(statusBadgeColor.copy(alpha = 0.16f))
                            .border(1.dp, statusBadgeColor.copy(alpha = 0.45f), RoundedCornerShape(8.dp))
                            .padding(horizontal = 8.dp, vertical = 3.dp)
                    ) {
                        Text(statusBadgeText, color = statusBadgeColor, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Text(clientName, color = TextPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(if (isFr) "Temps écoulé" else "Elapsed time", color = TextMuted, fontSize = 11.sp)
                        Text(
                            "$elapsedDays j / $planDurationDays j · " + (elapsedRatio * 100).toInt() + " %",
                            color = TextPrimary,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    LinearProgressIndicator(
                        progress = { elapsedRatio },
                        color = statusBadgeColor,
                        trackColor = BorderCol,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(if (isFr) "Jours restants" else "Days remaining", color = TextMuted, fontSize = 12.sp)
                    Text("$daysLeft jours", color = Emerald, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(if (isFr) "Durée du forfait" else "Plan duration", color = TextMuted, fontSize = 12.sp)
                    Text("$planDurationDays jours", color = TextPrimary, fontSize = 12.sp)
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(if (isFr) "Expiration" else "Expiration", color = TextMuted, fontSize = 12.sp)
                    Text(expirationLabel, color = TextPrimary, fontSize = 12.sp)
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(if (isFr) "Créé par" else "Created by", color = TextMuted, fontSize = 12.sp)
                    Text(resellerName, color = TextPrimary, fontWeight = FontWeight.Medium, fontSize = 12.sp)
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(if (isFr) "Identifiant appareil" else "Device ID", color = TextMuted, fontSize = 12.sp)
                    TextButton(
                        onClick = {
                            clipboard.setText(AnnotatedString(deviceId))
                            copiedDeviceId = true
                        }
                    ) {
                        Text(deviceId, color = TextPrimary, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
                        Spacer(Modifier.size(4.dp))
                        Icon(
                            if (copiedDeviceId) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                            contentDescription = null,
                            tint = if (copiedDeviceId) Emerald else TextMuted,
                            modifier = Modifier.size(14.dp)
                        )
                    }
                }
            }
        }

        // Activity Log Card (Live diagnostics — shareable for support)
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(Icons.Rounded.Terminal, contentDescription = null, tint = CyanAccent, modifier = Modifier.size(16.dp))
                        Text(
                            if (isFr) "Journal d'activité" else "Activity log",
                            color = TextPrimary,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text("(" + activityLogs.size + ")", color = TextMuted, fontSize = 11.sp)
                    }
                    IconButton(onClick = { showLogs = !showLogs }, modifier = Modifier.size(28.dp)) {
                        Icon(
                            if (showLogs) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                            contentDescription = null,
                            tint = TextMuted
                        )
                    }
                }
                if (showLogs) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                val text = activityLogs.joinToString("\\n").ifBlank { "Aucun événement." }
                                clipboard.setText(AnnotatedString(text))
                                copiedLogs = true
                            },
                            border = BorderStroke(1.dp, BorderCol),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                if (copiedLogs) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                contentDescription = null,
                                tint = Emerald,
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(Modifier.size(4.dp))
                            Text(if (copiedLogs) "Copié" else "Copier", color = TextPrimary, fontSize = 11.sp)
                        }
                        OutlinedButton(
                            onClick = onShareLogs,
                            border = BorderStroke(1.dp, BorderCol),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Rounded.Share, contentDescription = null, tint = CyanAccent, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.size(4.dp))
                            Text(if (isFr) "Partager" else "Share", color = TextPrimary, fontSize = 11.sp)
                        }
                        IconButton(onClick = onClearLogs) {
                            Icon(Icons.Rounded.Delete, contentDescription = null, tint = Danger, modifier = Modifier.size(16.dp))
                        }
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(SurfaceAlt.copy(alpha = 0.9f))
                            .border(1.dp, BorderCol, RoundedCornerShape(10.dp))
                            .padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        if (activityLogs.isEmpty()) {
                            Text(
                                if (isFr) "Aucun événement enregistré pour le moment." else "No events recorded yet.",
                                color = TextMuted,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        } else {
                            activityLogs.take(20).forEach { line ->
                                val lineColor = when {
                                    line.contains("[ERR]") || line.contains("Erreur") -> Danger
                                    line.contains("[WARN]") -> Color(0xFFFBBF24)
                                    line.contains("[OK]") -> EmeraldBright
                                    else -> TextMuted
                                }
                                Text(
                                    text = line,
                                    color = lineColor,
                                    fontSize = 10.sp,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }
                    }
                }
            }
        }

        // Community WhatsApp Group Card
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
            border = BorderStroke(1.dp, Emerald.copy(alpha = 0.35f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(if (isFr) "Communauté" else "Community", color = TextMuted, fontSize = 11.sp)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(Icons.Rounded.Chat, contentDescription = null, tint = EmeraldBright, modifier = Modifier.size(16.dp))
                        Text(
                            if (isFr) "Groupe WhatsApp" else "WhatsApp Group",
                            color = TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Text(
                        if (whatsappUrl.startsWith("https://")) {
                            if (isFr) "Support, annonces et entraide clients." else "Support, updates and community."
                        } else {
                            if (isFr) "Lien à définir dans Paramètres du panel." else "Link not configured yet."
                        },
                        color = TextMuted,
                        fontSize = 11.sp
                    )
                }
                Button(
                    onClick = { onOpenWhatsapp(whatsappUrl) },
                    enabled = whatsappUrl.startsWith("https://"),
                    colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = EmeraldInk),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Text(if (isFr) "Rejoindre" else "Join", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
fun HistoryScreen(
    modifier: Modifier = Modifier,
    quotaUsedGo: Double,
    sessions: List<KjvpnSessionRecord> = emptyList(),
    isFr: Boolean
) {
    val totalSessionSec = sessions.sumOf { it.durationSec }
    val totalHours = totalSessionSec / 3600L
    val totalMinutes = (totalSessionSec % 3600L) / 60L
    val maxSessionBytes = sessions.maxOfOrNull { (it.rxBytes + it.txBytes).coerceAtLeast(1L) } ?: 1L
    val dateFmt = remember { SimpleDateFormat("dd/MM · HH:mm", Locale.FRANCE) }
    val timeFmt = remember { SimpleDateFormat("HH:mm", Locale.FRANCE) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text(if (isFr) "Historique" else "History", color = TextPrimary, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text(
            if (isFr) "Votre consommation et vos sessions VPN récentes" else "Your usage and recent VPN sessions",
            color = TextMuted,
            fontSize = 13.sp
        )
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                border = BorderStroke(1.dp, BorderCol),
                modifier = Modifier.weight(1f)
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(if (isFr) "Total consommé" else "Total used", color = TextMuted, fontSize = 11.sp)
                    Spacer(Modifier.height(4.dp))
                    Text(String.format("%.2f Go", quotaUsedGo), color = Emerald, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                }
            }
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                border = BorderStroke(1.dp, BorderCol),
                modifier = Modifier.weight(1f)
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(if (isFr) "Temps connecté" else "Time connected", color = TextMuted, fontSize = 11.sp)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        totalHours.toString() + " h " + totalMinutes.toString().padStart(2, '0'),
                        color = CyanAccent,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        sessions.size.toString() + if (isFr) " sessions" else " sessions",
                        color = TextMuted,
                        fontSize = 10.sp
                    )
                }
            }
        }
        if (sessions.isEmpty()) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                border = BorderStroke(1.dp, BorderCol),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    if (isFr) "Aucune session enregistrée pour le moment. Connectez-vous au VPN pour démarrer le suivi."
                    else "No sessions recorded yet.",
                    color = TextMuted,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(16.dp)
                )
            }
        } else {
            sessions.forEach { rec ->
                val usedBytes = (rec.rxBytes + rec.txBytes).coerceAtLeast(0L)
                val barRatio = (usedBytes.toFloat() / maxSessionBytes.toFloat()).coerceIn(0.04f, 1f)
                val durText = if (rec.durationSec >= 3600L) {
                    (rec.durationSec / 3600L).toString() + " h " + ((rec.durationSec % 3600L) / 60L).toString().padStart(2, '0')
                } else {
                    ((rec.durationSec / 60L).coerceAtLeast(1L)).toString() + " min"
                }
                val startLabel = if (rec.startMs > 0L) dateFmt.format(Date(rec.startMs)) else "—"
                val endLabel = if (rec.endMs > 0L) timeFmt.format(Date(rec.endMs)) else "—"
                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                    border = BorderStroke(1.dp, BorderCol),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(startLabel + " → " + endLabel, color = TextPrimary, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                            Text(formatBytesTotal(usedBytes), color = EmeraldBright, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        LinearProgressIndicator(
                            progress = { barRatio },
                            color = Emerald,
                            trackColor = BorderCol,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(rec.serverName, color = TextMuted, fontSize = 11.sp)
                            Text(durText + " connecté", color = TextMuted, fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun MediaServicesScreen(
    modifier: Modifier = Modifier,
    services: List<KjvpnServiceItem>,
    isFr: Boolean
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(if (isFr) "Services KJVPN" else "KJVPN Services", color = TextPrimary, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text(
            if (isFr) "Configuration gérée automatiquement depuis le panel." else "Managed automatically from the panel.",
            color = TextMuted,
            fontSize = 13.sp
        )
        if (services.isEmpty()) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                border = BorderStroke(1.dp, BorderCol),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    "Aucun service actif pour le moment.",
                    color = TextMuted,
                    modifier = Modifier.padding(16.dp),
                    fontSize = 13.sp
                )
            }
        } else {
            services.forEach { svc ->
                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
                    border = BorderStroke(1.dp, BorderCol),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(svc.name, color = TextPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(svc.category, color = TextMuted, fontSize = 12.sp)
                        }
                        Text("Actif", color = Emerald, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileScreen(
    modifier: Modifier = Modifier,
    clientName: String,
    resellerName: String,
    deviceId: String,
    expirationLabel: String,
    language: String,
    autoReconnect: Boolean,
    sharePc: Boolean,
    economyMode: Boolean,
    alertsEnabled: Boolean,
    onLanguageChange: (String) -> Unit,
    onAutoReconnectChange: (Boolean) -> Unit,
    onSharePcChange: (Boolean) -> Unit,
    onEconomyModeChange: (Boolean) -> Unit,
    onAlertsChange: (Boolean) -> Unit,
    onRefreshServers: () -> Unit,
    onClearLocalData: () -> Unit,
    onLogout: () -> Unit
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(clientName, color = TextPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Text("Créé par $resellerName", color = TextMuted, fontSize = 12.sp)
                Text("Expire : $expirationLabel", color = TextMuted, fontSize = 12.sp)
                Text(deviceId, color = Emerald, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
            }
        }

        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = CardBg.copy(alpha = 0.78f)),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Langue", color = TextPrimary, fontSize = 14.sp)
                    Row {
                        TextButton(onClick = { onLanguageChange("fr") }) {
                            Text("FR", color = if (language == "fr") Emerald else TextMuted)
                        }
                        TextButton(onClick = { onLanguageChange("en") }) {
                            Text("EN", color = if (language == "en") Emerald else TextMuted)
                        }
                    }
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Reconnexion automatique", color = TextPrimary, fontSize = 14.sp)
                    Switch(checked = autoReconnect, onCheckedChange = onAutoReconnectChange)
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Partager avec un PC (PdaNet)", color = TextPrimary, fontSize = 14.sp)
                    Switch(checked = sharePc, onCheckedChange = onSharePcChange)
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Mode économie", color = TextPrimary, fontSize = 14.sp)
                    Switch(checked = economyMode, onCheckedChange = onEconomyModeChange)
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Alertes quota & expiration", color = TextPrimary, fontSize = 14.sp)
                    Switch(checked = alertsEnabled, onCheckedChange = onAlertsChange)
                }
            }
        }

        OutlinedButton(
            onClick = onRefreshServers,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Synchroniser les serveurs", color = TextPrimary)
        }

        OutlinedButton(
            onClick = onClearLocalData,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, BorderCol),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Effacer les données locales", color = TextMuted)
        }

        OutlinedButton(
            onClick = onLogout,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, Color(0xFFDC2626).copy(alpha = 0.6f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Déconnexion", color = Danger, fontWeight = FontWeight.SemiBold)
        }

        Text(
            "Version 1.0.72 (73) · Gérée depuis votre panel KJVPN",
            color = TextMuted,
            fontSize = 11.sp
        )
    }
}
`;

  const configBuilderKt = `package com.kjvpn.client.protocol

import org.json.JSONArray
import org.json.JSONObject

/**
 * Construit dynamiquement un config.json Xray-core depuis la configuration reçue du panel.
 * Supporte TCP Reality (xtls-rprx-vision), gRPC Reality et WebSocket TLS avec SNI / Host libres.
 */
object XrayConfigBuilder {

    fun build(
        endpoint: VlessEndpoint,
        remoteDns: String = "https+local://1.1.1.1/dns-query",
        blockAds: Boolean = true,
        bypassLan: Boolean = true,
        socksPort: Int = 10808,
        httpPort: Int = 10809,
        ipv6Enabled: Boolean = false
    ): String {
        val user = JSONObject()
            .put("id", endpoint.uuid)
            .put("encryption", endpoint.encryption.ifBlank { "none" })
        if (endpoint.flow.isNotBlank() && endpoint.transport == "tcp") {
            user.put("flow", endpoint.flow)
        }

        val stream = JSONObject()
            .put("network", endpoint.transport)
            .put("security", endpoint.security)

        when (endpoint.security) {
            "reality" -> stream.put(
                "realitySettings",
                JSONObject()
                    .put("show", false)
                    .put("fingerprint", endpoint.fingerprint.ifBlank { "chrome" })
                    .put("serverName", endpoint.sni.ifBlank { endpoint.address })
                    .put("publicKey", endpoint.publicKey)
                    .put("shortId", endpoint.shortId)
                    .put("spiderX", endpoint.spiderX.ifBlank { "/" })
            )
            "tls" -> stream.put(
                "tlsSettings",
                JSONObject()
                    .put("serverName", endpoint.sni.ifBlank { endpoint.address })
                    .put("fingerprint", endpoint.fingerprint.ifBlank { "chrome" })
            )
        }

        when (endpoint.transport) {
            "ws" -> {
                val ws = JSONObject().put("path", endpoint.path.ifBlank { "/" })
                if (endpoint.host.isNotBlank()) ws.put("host", endpoint.host)
                stream.put("wsSettings", ws)
            }
            "grpc" -> stream.put(
                "grpcSettings",
                JSONObject()
                    .put("serviceName", endpoint.serviceName)
                    .put("multiMode", false)
            )
        }

        val proxyOutbound = JSONObject()
            .put("tag", "proxy")
            .put("protocol", "vless")
            .put(
                "settings",
                JSONObject().put(
                    "vnext",
                    JSONArray().put(
                        JSONObject()
                            .put("address", endpoint.address)
                            .put("port", endpoint.port)
                            .put("users", JSONArray().put(user))
                    )
                )
            )
            .put("streamSettings", stream)

        val rules = JSONArray()
        if (bypassLan) {
            val privateCidrs = JSONArray()
                .put("0.0.0.0/8")
                .put("10.0.0.0/8")
                .put("100.64.0.0/10")
                .put("127.0.0.0/8")
                .put("169.254.0.0/16")
                .put("172.16.0.0/12")
                .put("192.0.0.0/24")
                .put("192.168.0.0/16")
                .put("224.0.0.0/4")
                .put("240.0.0.0/4")
                .put("::1/128")
                .put("fc00::/7")
                .put("fe80::/10")
            rules.put(
                JSONObject()
                    .put("type", "field")
                    .put("ip", privateCidrs)
                    .put("outboundTag", "direct")
            )
        }
        rules.put(
            JSONObject()
                .put("type", "field")
                .put("network", "tcp,udp")
                .put("outboundTag", "proxy")
        )

        return JSONObject()
            .put("log", JSONObject().put("loglevel", "warning"))
            .put(
                "dns",
                JSONObject()
                    .put("queryStrategy", if (ipv6Enabled) "UseIP" else "UseIPv4")
                    .put("servers", JSONArray().put(remoteDns))
            )
            .put(
                "inbounds",
                JSONArray()
                    .put(
                        JSONObject()
                            .put("tag", "socks-in")
                            .put("listen", "127.0.0.1")
                            .put("port", socksPort)
                            .put("protocol", "socks")
                            .put("settings", JSONObject().put("auth", "noauth").put("udp", true))
                    )
                    .put(
                        JSONObject()
                            .put("tag", "http-in")
                            .put("listen", "127.0.0.1")
                            .put("port", httpPort)
                            .put("protocol", "http")
                    )
            )
            .put(
                "outbounds",
                JSONArray()
                    .put(proxyOutbound)
                    .put(JSONObject().put("tag", "direct").put("protocol", "freedom"))
                    .put(JSONObject().put("tag", "block").put("protocol", "blackhole"))
            )
            .put(
                "routing",
                JSONObject()
                    .put("domainStrategy", "IPIfNonMatch")
                    .put("rules", rules)
            )
            .toString(2)
    }
}
`;

  const vpnServiceKt = `package com.kjvpn.client.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import com.kjvpn.client.data.SessionStorage
import libv2ray.CoreCallbackHandler
import libv2ray.CoreController
import libv2ray.Libv2ray
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Service Android VpnService pilotant Xray-core pour le client KJVPN.
 */
class VlessVpnService : VpnService() {

    companion object {
        const val ACTION_START = "com.kjvpn.client.START"
        const val ACTION_STOP = "com.kjvpn.client.STOP"
        const val EXTRA_CONFIG_JSON = "extra_config_json"
        const val EXTRA_PROFILE_NAME = "extra_profile_name"

        @Volatile
        var isServiceRunning: Boolean = false
            private set

        @Volatile
        var isStarting: Boolean = false
            private set

        @Volatile
        var lastError: String? = null
            private set

        private const val TAG = "KjvpnVpnService"
        private const val CHANNEL_ID = "kjvpn_channel"
        private const val NOTIFICATION_ID = 1001
        private const val MTU = ${settings.mtu}
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var tunInterface: ParcelFileDescriptor? = null
    private var coreController: CoreController? = null
    @Volatile
    private var userRequestedStop: Boolean = false

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return when (intent?.action) {
            ACTION_STOP -> {
                userRequestedStop = true
                stopTunnel()
                START_NOT_STICKY
            }
            ACTION_START -> {
                userRequestedStop = false
                val configJson = intent.getStringExtra(EXTRA_CONFIG_JSON) ?: loadBundledConfig()
                val label = intent.getStringExtra(EXTRA_PROFILE_NAME) ?: "Mode automatique"
                startTunnel(configJson, label)
                START_STICKY
            }
            else -> START_NOT_STICKY
        }
    }

    private fun startTunnel(configJson: String, label: String) {
        if (isServiceRunning) stopTunnel()
        userRequestedStop = false
        lastError = null
        isStarting = true

        val notification = buildNotification("Connexion · $label…")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        scope.launch {
            try {
                SessionStorage.appendLog(this@VlessVpnService, "INFO", "Démarrage tunnel · " + label)
                val safeConfig = sanitizeConfigForMissingGeoDat(configJson)

                if (
                    safeConfig.contains("c2VjcmV0LXB1YmxpYy1rZXktZGVtby12bGVzcy1yZWFsaXR5") ||
                    safeConfig.contains("Z3JwYy1yZWFsaXR5LWRlbW8ta2V5LXZlbHRyby0yMDI2")
                ) {
                    throw IllegalStateException(
                        "Aucun serveur VPN réel n’est encore chargé sur cet appareil. Synchronisez votre abonnement depuis le panel puis réessayez."
                    )
                }

                val builder = Builder()
                    .setSession("KJVPN")
                    .setMtu(MTU)
                    .addAddress("10.0.0.2", 30)
                    .addRoute("0.0.0.0", 0)
                    .addDnsServer("${dnsAddress}")
                    .setBlocking(true)

${ipv6Block}

                // Split tunneling (${routing.splitTunnelMode})
${splitTunnelSnippet}${selfExclusionNote}

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    builder.setMetered(false)
                }

                tunInterface = builder.establish()
                    ?: throw IllegalStateException("Impossible de créer le descripteur TUN.")
                SessionStorage.appendLog(this@VlessVpnService, "OK", "Interface TUN ouverte")

                Libv2ray.initCoreEnv(filesDir.absolutePath, "")
                val controller = Libv2ray.newCoreController(
                    object : CoreCallbackHandler {
                        override fun startup(): Long {
                            Log.d(TAG, "Xray démarré")
                            SessionStorage.appendLog(this@VlessVpnService, "OK", "Moteur Xray démarré")
                            return 0
                        }

                        override fun shutdown(): Long {
                            Log.d(TAG, "Xray arrêté")
                            if (!userRequestedStop && lastError.isNullOrBlank()) {
                                lastError = "Xray s'est arrêté de manière inattendue."
                            }
                            SessionStorage.appendLog(
                                this@VlessVpnService,
                                if (userRequestedStop) "INFO" else "WARN",
                                if (userRequestedStop) "Moteur Xray arrêté" else "Moteur Xray arrêté de manière inattendue"
                            )
                            isStarting = false
                            isServiceRunning = false
                            return 0
                        }

                        override fun onEmitStatus(code: Long, status: String?): Long {
                            Log.d(TAG, "Xray status [$code]: $status")
                            if (!status.isNullOrBlank()) {
                                SessionStorage.appendLog(
                                    this@VlessVpnService,
                                    if (code == 0L) "INFO" else "ERR",
                                    "Xray [$code]: " + status
                                )
                            }
                            if (code != 0L && !status.isNullOrBlank()) {
                                lastError = "Xray [$code]: $status"
                            }
                            return 0
                        }
                    }
                )
                coreController = controller
                controller.startLoop(safeConfig, tunInterface!!.fd)

                isStarting = false
                isServiceRunning = true
                SessionStorage.appendLog(this@VlessVpnService, "OK", "Protection active · " + label)
                updateNotification("Protection active · $label")
            } catch (e: Exception) {
                Log.e(TAG, "Échec du démarrage du tunnel KJVPN", e)
                lastError = e.javaClass.simpleName + ": " + (e.message ?: "Erreur inconnue")
                SessionStorage.appendLog(this@VlessVpnService, "ERR", lastError ?: "Erreur inconnue")
                stopTunnel()
            }
        }
    }

    private fun sanitizeConfigForMissingGeoDat(rawJson: String): String {
        val hasGeoIp = File(filesDir, "geoip.dat").exists()
        val hasGeoSite = File(filesDir, "geosite.dat").exists()
        if (hasGeoIp && hasGeoSite) return rawJson
        return runCatching {
            val root = JSONObject(rawJson)
            val hasFakeDns = root.has("fakedns")
            root.optJSONObject("dns")?.let { dns ->
                val servers = dns.optJSONArray("servers")
                if (servers != null) {
                    val clean = JSONArray()
                    for (i in 0 until servers.length()) {
                        val item = servers.opt(i)
                        if (item is String) {
                            if (!hasFakeDns && item == "fakedns") continue
                            if (!hasGeoSite && item.contains("geosite:")) continue
                            if (!hasGeoIp && item.contains("geoip:")) continue
                            clean.put(item)
                        } else if (item is JSONObject) {
                            val domains = item.optJSONArray("domains")
                            if (domains != null && !hasGeoSite) {
                                val cd = JSONArray()
                                for (j in 0 until domains.length()) {
                                    val d = domains.optString(j)
                                    if (!d.startsWith("geosite:") && !d.startsWith("geoip:")) cd.put(d)
                                }
                                if (cd.length() == 0) continue
                                item.put("domains", cd)
                            }
                            clean.put(item)
                        }
                    }
                    if (clean.length() == 0) {
                        clean.put("1.1.1.1").put("8.8.8.8")
                    }
                    dns.put("servers", clean)
                }
            }
            if (!hasFakeDns) {
                root.optJSONArray("inbounds")?.let { inbounds ->
                    for (i in 0 until inbounds.length()) {
                        val sniffing = inbounds.optJSONObject(i)?.optJSONObject("sniffing") ?: continue
                        val overrides = sniffing.optJSONArray("destOverride") ?: continue
                        val clean = JSONArray()
                        for (j in 0 until overrides.length()) {
                            val v = overrides.optString(j)
                            if (v != "fakedns") clean.put(v)
                        }
                        sniffing.put("destOverride", clean)
                    }
                }
            }
            root.optJSONObject("routing")?.let { routing ->
                val rules = routing.optJSONArray("rules") ?: return@let
                val cleanRules = JSONArray()
                val privateCidrs = listOf(
                    "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8",
                    "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.168.0.0/16",
                    "224.0.0.0/4", "240.0.0.0/4", "::1/128", "fc00::/7", "fe80::/10"
                )
                for (i in 0 until rules.length()) {
                    val rule = rules.optJSONObject(i) ?: continue
                    var hadMatcher = false
                    var hasMatcher = false
                    val domains = rule.optJSONArray("domain")
                    if (domains != null) {
                        hadMatcher = true
                        val cd = JSONArray()
                        for (j in 0 until domains.length()) {
                            val d = domains.optString(j)
                            if (!hasGeoSite && d.startsWith("geosite:")) continue
                            if (!hasGeoIp && d.startsWith("geoip:")) continue
                            cd.put(d)
                        }
                        if (cd.length() > 0) {
                            rule.put("domain", cd)
                            hasMatcher = true
                        } else {
                            rule.remove("domain")
                        }
                    }
                    val ips = rule.optJSONArray("ip")
                    if (ips != null) {
                        hadMatcher = true
                        val ci = JSONArray()
                        for (j in 0 until ips.length()) {
                            val ip = ips.optString(j)
                            if (!hasGeoIp && ip == "geoip:private") {
                                privateCidrs.forEach { ci.put(it) }
                            } else if (!hasGeoIp && ip.startsWith("geoip:")) {
                                continue
                            } else {
                                ci.put(ip)
                            }
                        }
                        if (ci.length() > 0) {
                            rule.put("ip", ci)
                            hasMatcher = true
                        } else {
                            rule.remove("ip")
                        }
                    }
                    if (hadMatcher && !hasMatcher && !rule.has("network") && !rule.has("port") && !rule.has("inboundTag")) {
                        continue
                    }
                    cleanRules.put(rule)
                }
                routing.put("rules", cleanRules)
            }
            root.toString(2)
        }.getOrDefault(rawJson)
    }

    private fun stopTunnel() {
        isStarting = false
        isServiceRunning = false
        runCatching { coreController?.stopLoop() }
        coreController = null
        runCatching { tunInterface?.close() }
        tunInterface = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onRevoke() {
        lastError = "VPN révoqué par Android ou une autre application."
        SessionStorage.appendLog(this, "WARN", "VPN révoqué par Android")
        stopTunnel()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopTunnel()
        scope.cancel()
        super.onDestroy()
    }

    private fun loadBundledConfig(): String =
        assets.open("config.json").bufferedReader().use { it.readText() }

    private fun createNotificationChannel() {
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(CHANNEL_ID, "KJVPN", NotificationManager.IMPORTANCE_LOW)
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(text: String): Notification {
        val stopPending = PendingIntent.getService(
            this,
            0,
            Intent(this, VlessVpnService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("KJVPN")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .addAction(0, "Déconnecter", stopPending)
            .build()
    }

    private fun updateNotification(text: String) {
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification(text))
    }
}
`;

  const parserKt = `package com.kjvpn.client.protocol

data class VlessEndpoint(
    val name: String,
    val uuid: String,
    val address: String,
    val port: Int,
    val encryption: String = "none",
    val flow: String = "",
    val security: String = "none",
    val transport: String = "tcp",
    val sni: String = "",
    val fingerprint: String = "chrome",
    val publicKey: String = "",
    val shortId: String = "",
    val spiderX: String = "/",
    val path: String = "/",
    val host: String = "",
    val serviceName: String = "",
    val alpn: String = ""
)
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />

    <application
        android:allowBackup="false"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:theme="@style/Theme.Kjvpn.Launch">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".service.VlessVpnService"
            android:exported="false"
            android:permission="android.permission.BIND_VPN_SERVICE"
            android:foregroundServiceType="specialUse">
            <intent-filter>
                <action android:name="android.net.VpnService" />
            </intent-filter>
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="vpn_tunnel" />
        </service>

        <service
            android:name=".service.KjvpnTileService"
            android:exported="true"
            android:icon="@android:drawable/ic_lock_lock"
            android:label="@string/tile_label"
            android:permission="android.permission.BIND_QUICK_SETTINGS_TILE">
            <intent-filter>
                <action android:name="android.service.quicksettings.action.QS_TILE" />
            </intent-filter>
        </service>

    </application>
</manifest>
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">KJVPN</string>
    <string name="tile_label">KJVPN</string>
</resources>
`;

  const stylesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.Kjvpn.Launch" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">#0B0F14</item>
        <item name="android:colorBackground">#0B0F14</item>
        <item name="android:statusBarColor">#0B0F14</item>
        <item name="android:navigationBarColor">#0B0F14</item>
        <item name="android:windowLightStatusBar">false</item>
    </style>
</resources>
`;

  const stylesV31Xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.Kjvpn.Launch" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">#0B0F14</item>
        <item name="android:colorBackground">#0B0F14</item>
        <item name="android:statusBarColor">#0B0F14</item>
        <item name="android:navigationBarColor">#0B0F14</item>
        <item name="android:windowLightStatusBar">false</item>
        <item name="android:windowSplashScreenBackground">#0B0F14</item>
        <item name="android:windowSplashScreenIconBackgroundColor">#0B0F14</item>
        <item name="android:windowSplashScreenAnimationDuration">0</item>
    </style>
</resources>
`;

  const appGradleKts = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.kjvpn.client"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.kjvpn.client"
        minSdk = 26
        targetSdk = 35
        versionCode = 74
        versionName = "1.0.73"

        // URL HTTPS active de votre backend Express KJVPN
        buildConfigField("String", "API_BASE_URL", "\\"https://kjvpn.kjfbtech.xyz:8443\\"")
        buildConfigField("String", "WHATSAPP_GROUP_URL", "\\"${escapedWhatsappUrl}\\"")

        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    // Placer libv2ray.aar (compilé depuis Xray-core / AndroidLibXrayLite) dans app/libs/
    implementation(fileTree(mapOf("dir" to "libs", "include" to listOf("*.aar", "*.jar"))))

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
}
`;

  const rootGradleKts = `plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21" apply false
}
`;

  const settingsGradleKts = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "KJVPN"
include(":app")
`;

  const gradleProps = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`;

  const gradleWrapperProps = `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip
networkTimeout=60000
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`;

  const kjvpnProtocolKt = `package com.kjvpn.client.protocol

enum class KjvpnProtocol(val apiKey: String, val label: String) {
    VLESS("vless", "VLESS"),
    UDP_ZIVPN("udp", "UDP (ZiVPN)"),
    CUSTOM_PAYLOAD("payload", "Custom Payload"),
    CUSTOM_SSH("ssh", "Custom SSH");

    companion object {
        fun fromApi(raw: String?): KjvpnProtocol = when (raw?.trim()?.lowercase()) {
            "udp", "zivpn" -> UDP_ZIVPN
            "payload", "custom_payload" -> CUSTOM_PAYLOAD
            "ssh", "custom_ssh" -> CUSTOM_SSH
            else -> VLESS
        }
    }
}

/**
 * Modele interne des parametres recus via HTTPS apres activation par jeton.
 * Les champs techniques (hote, port, payload, identifiants) ne sont jamais
 * affiches dans l'interface client.
 */
data class KjvpnServerProfile(
    val id: String,
    val displayName: String,
    val protocol: KjvpnProtocol,
    val host: String,
    val port: Int,
    val useTls: Boolean = true,
    val sni: String = "",
    val udpPortRange: String? = null,
    val udpObfs: String? = null,
    val customPayload: String? = null,
    val sshUsername: String? = null
)

/**
 * Remplace les balises de payload HTTP/WebSocket standard :
 * [crlf], [cr], [lf], [host], [port], [split].
 */
object PayloadFormatter {
    fun expand(template: String, host: String, port: Int): List<String> {
        val normalized = template
            .replace("[host_port]", "$host:$port", ignoreCase = true)
            .replace("[host]", host, ignoreCase = true)
            .replace("[port]", port.toString(), ignoreCase = true)
            .replace("[crlf]", "\\r\\n", ignoreCase = true)
            .replace("[cr]", "\\r", ignoreCase = true)
            .replace("[lf]", "\\n", ignoreCase = true)

        return normalized
            .split(Regex("\\\\[split\\\\]", RegexOption.IGNORE_CASE))
            .map { it }
            .filter { it.isNotEmpty() }
    }
}
`;

  const usageTrackerKt = `package com.kjvpn.client.data

import android.net.TrafficStats
import android.os.Process

/**
 * Calcule les octets consommes (delta) par l'UID KJVPN pour la remontee
 * periodique vers /api/public/appareil/conso (notamment pour UDP ZiVPN).
 */
class UsageTracker {
    private var lastRx = TrafficStats.getUidRxBytes(Process.myUid()).coerceAtLeast(0L)
    private var lastTx = TrafficStats.getUidTxBytes(Process.myUid()).coerceAtLeast(0L)

    fun readDelta(): Pair<Long, Long> {
        val uid = Process.myUid()
        val nowRx = TrafficStats.getUidRxBytes(uid)
        val nowTx = TrafficStats.getUidTxBytes(uid)
        if (nowRx < 0 || nowTx < 0) return 0L to 0L
        val dRx = (nowRx - lastRx).coerceAtLeast(0L)
        val dTx = (nowTx - lastTx).coerceAtLeast(0L)
        lastRx = nowRx
        lastTx = nowTx
        return dRx to dTx
    }
}
`;


  const deployGuideMd = `# Guide complet de déploiement KJVPN (VPS Xray + API + APK Android)

## 1. Déployer le backend API Node.js sur votre VPS
1. Téléchargez le pack backend depuis le panel KJVPN : **Paramètres → Télécharger le pack (.zip)**.
2. Copiez \`server.js\`, \`serveurs-avances.js\`, \`api-mobile.js\` et \`.env.example\` dans votre dossier backend sur le VPS.
3. Créez le fichier \`.env\` (sans le partager) :
   \`\`\`bash
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   # Collez la valeur générée dans SESSION_SECRET=
   \`\`\`
4. Renseignez \`CORS_ORIGIN=https://panel.votre-domaine.com\` et \`NODE_ENV=production\`.
5. Démarrez avec PM2 :
   \`\`\`bash
   set -a; source .env; set +a
   pm2 start server.js --name kjvpn-api --update-env
   pm2 save
   \`\`\`
6. Configurez **Nginx + Certbot (HTTPS)** avec le fichier \`nginx-kjvpn.conf\` inclus dans le pack.

## 2. Installer et configurer vos serveurs Xray-core
1. Sur chaque VPS de sortie, exécutez le script VPS généré dans **Veltro → Déploiement → Serveur VPS**.
2. Choisissez votre mode :
   - **TCP + REALITY (port 443)** : très stable, chiffrement direct.
   - **WebSocket + TLS (port 443)** : idéal derrière Nginx ou CDN avec **SNI et Host WebSocket libres**.
   - **gRPC + REALITY (port 443)** : connexions multiplexées résistantes aux coupures.
3. Ajoutez vos serveurs dans le panel KJVPN (**Serveurs → Ajouter un serveur**). Aucune restriction de domaine ne bloque votre SNI ou votre Host WebSocket.

## 3. Relier le panel web à votre API
- Configurez \`VITE_API_URL=https://api.votre-domaine.com\` dans les variables d'environnement de déploiement de votre panel web.

## 4. Compiler l'APK client Android KJVPN
1. Ouvrez ce dossier \`KJVPN\` dans **Android Studio** (Ladybug / Meerkat ou plus récent).
2. Dans \`app/build.gradle.kts\`, remplacez \`https://api.votre-domaine.com\` par l'URL HTTPS réelle de votre API.
3. Créez \`app/libs/\` et ajoutez \`libv2ray.aar\` (compilé depuis *AndroidLibXrayLite* / Xray-core via \`gomobile\`).
4. Intégrez **hev-socks5-tunnel** (*tun2socks*) dans \`VlessVpnService.kt\` pour relier \`tunInterface!!.fd\` à \`127.0.0.1:${settings.socksPort}\`.
5. Cliquez sur **Sync Project with Gradle Files**, puis **Build → Generate Signed Bundle / APK** pour obtenir votre APK client.

## 5. Moteurs Android requis par protocole
| Protocole | Paramètres côté panel | Moteur natif Android à intégrer |
| --- | --- | --- |
| **VLESS** | Lien \`vless://\` ou manuel (TCP/WS/gRPC, SNI & Host WS libres) | \`libv2ray.aar\` (Xray-core) + \`hev-socks5-tunnel\` |
| **UDP (ZiVPN)** | Serveur, port UDP, mot de passe, plage de ports, obfs | Binaire natif ZiVPN / Hysteria (\`libzivpn.so\`) + \`tun2socks\` |
| **Custom Payload** | Serveur, port (80/443/8080), payload, SNI optionnel | Dialer HTTP/TLS + \`PayloadFormatter.kt\` + \`hev-socks5-tunnel\` |
| **Custom SSH** | IP/domaine VPS, port (80/443/8080), user, mot de passe, payload optionnel | Client SSH (JSch / SSHJ / \`sshlib\`) + \`PayloadFormatter.kt\` + \`hev-socks5-tunnel\` |

> Remarque importante : dans ce projet généré, seul le modèle **VLESS** est pré-câblé avec \`XrayConfigBuilder.kt\`. Pour exécuter **UDP ZiVPN**, **Custom Payload** et **Custom SSH** en production sur Android, ajoutez les bibliothèques natives correspondantes dans \`app/libs/\` et branchez-les dans \`VlessVpnService.kt\`.

## 6. Sécurité, vouchers & suivi des vrais Go consommés
- L'APK client **ne contient aucun champ \`vless://\`, mot de passe SSH/UDP ou payload visible** : l'utilisateur active son appareil uniquement via un jeton \`KJVPN-...\` généré par vous ou un revendeur.
- La clé appareil (\`kjd_...\`) est stockée chiffrée via \`EncryptedSharedPreferences\` (Android Keystore).
- Activez le HTTPS obligatoire (\`usesCleartextTraffic="false"\`) et renseignez \`CREDENTIALS_KEY\` et \`METRICS_KEY\` dans le \`.env\` du VPS.
- **VLESS (Xray-core)** : exécutez \`kjvpn-quota-agent.py\` (fourni dans le pack backend) en cron toutes les 2 minutes pour envoyer les octets exacts vers \`POST /api/public/interne/quota\`.
- **UDP (ZiVPN)** : le binaire ZiVPN v1.5.0 ne fournit pas d'API de stats par mot de passe ; utilisez \`UsageTracker.kt\` (\`TrafficStats\`) pour remonter la consommation vers \`POST /api/public/appareil/conso\`, ou migrez vers Hysteria 2 plus tard pour un comptage serveur natif.
- **Vouchers** : \`KjvpnApiClient.redeemVoucher(deviceKey, code)\` appelle \`POST /api/public/vouchers/utiliser\` pour créditer immédiatement Go et jours restants.
- **Port 443/tcp** : si Xray écoute déjà sur \`443/tcp\`, placez Nginx en façade sur \`443/tcp\` (API sur \`127.0.0.1:3001\` + Xray WS en local sur \`127.0.0.1:10000\`).
`;

  return [
    {
      id: 'main-activity',
      filename: 'MainActivity.kt',
      path: 'app/src/main/java/com/kjvpn/client/MainActivity.kt',
      language: 'kotlin',
      summary: 'Navigation KJVPN (4 onglets Obsidian & Émeraude), activation par jeton, VpnService.prepare() et POST_NOTIFICATIONS.',
      content: mainActivityKt,
    },
    {
      id: 'api-client',
      filename: 'KjvpnApiClient.kt',
      path: 'app/src/main/java/com/kjvpn/client/data/KjvpnApiClient.kt',
      language: 'kotlin',
      summary: 'Appels HTTPS vers /jetons/activer, /appareil/statut, /appareil/conso et /vouchers/utiliser (sans exposer les liens vless://).',
      content: apiClientKt,
    },
    {
      id: 'screens',
      filename: 'KjvpnScreens.kt',
      path: 'app/src/main/java/com/kjvpn/client/ui/KjvpnScreens.kt',
      language: 'kotlin',
      summary: 'Écrans client Obsidian & Émeraude : ActivationScreen, HomeScreen, HistoryScreen, MediaServicesScreen et ProfileScreen.',
      content: screensKt,
    },
    {
      id: 'storage',
      filename: 'SessionStorage.kt',
      path: 'app/src/main/java/com/kjvpn/client/data/SessionStorage.kt',
      language: 'kotlin',
      summary: 'Stockage chiffré de la clé appareil (EncryptedSharedPreferences / Android Keystore) et préférences UI.',
      content: sessionStorageKt,
    },
    {
      id: 'tile',
      filename: 'KjvpnTileService.kt',
      path: 'app/src/main/java/com/kjvpn/client/service/KjvpnTileService.kt',
      language: 'kotlin',
      summary: 'Tuile rapide Android (Quick Settings) pour connecter ou couper KJVPN en 1 geste.',
      content: tileServiceKt,
    },
    {
      id: 'service',
      filename: 'VlessVpnService.kt',
      path: 'app/src/main/java/com/kjvpn/client/service/VlessVpnService.kt',
      language: 'kotlin',
      summary: 'Service Android VpnService avec interface TUN, split tunneling et pont libv2ray.',
      content: vpnServiceKt,
    },
    {
      id: 'config-builder',
      filename: 'XrayConfigBuilder.kt',
      path: 'app/src/main/java/com/kjvpn/client/protocol/XrayConfigBuilder.kt',
      language: 'kotlin',
      summary: 'Générateur Kotlin de config.json Xray-core (TCP Reality, gRPC, WebSocket SNI/Host libres).',
      content: configBuilderKt,
    },
    {
      id: 'endpoint',
      filename: 'VlessEndpoint.kt',
      path: 'app/src/main/java/com/kjvpn/client/protocol/VlessEndpoint.kt',
      language: 'kotlin',
      summary: 'Modèle interne des paramètres Xray reçus automatiquement depuis le serveur (jamais saisi par le client).',
      content: parserKt,
    },
    {
      id: 'protocols',
      filename: 'KjvpnProtocol.kt',
      path: 'app/src/main/java/com/kjvpn/client/protocol/KjvpnProtocol.kt',
      language: 'kotlin',
      summary: 'Enum multi-protocoles (VLESS, UDP ZiVPN, Custom Payload, Custom SSH) et helper PayloadFormatter ([crlf], [host], [port], [split]).',
      content: kjvpnProtocolKt,
    },
    {
      id: 'usage-tracker',
      filename: 'UsageTracker.kt',
      path: 'app/src/main/java/com/kjvpn/client/data/UsageTracker.kt',
      language: 'kotlin',
      summary: 'Compteur de delta TrafficStats Android pour remonter les Go consommés vers /api/public/appareil/conso.',
      content: usageTrackerKt,
    },
    {
      id: 'config',
      filename: 'config.json',
      path: 'app/src/main/assets/config.json',
      language: 'json',
      summary: `Configuration Xray de base pour test moteur (${profile.transport.toUpperCase()} / ${profile.security.toUpperCase()}).`,
      content: xrayJson,
    },
    {
      id: 'manifest',
      filename: 'AndroidManifest.xml',
      path: 'app/src/main/AndroidManifest.xml',
      language: 'xml',
      summary: 'Permissions VPN, notifications, exemption batterie, HTTPS obligatoire et Quick Settings Tile.',
      content: manifestXml,
    },
    {
      id: 'strings',
      filename: 'strings.xml',
      path: 'app/src/main/res/values/strings.xml',
      language: 'xml',
      summary: 'Nom officiel KJVPN de l’application et de la tuile rapide.',
      content: stringsXml,
    },
    {
      id: 'styles',
      filename: 'styles.xml',
      path: 'app/src/main/res/values/styles.xml',
      language: 'xml',
      summary: 'Thème de lancement sombre #0B0F14 pour supprimer l’écran gris au démarrage.',
      content: stylesXml,
    },
    {
      id: 'styles-v31',
      filename: 'styles.xml (Android 12+)',
      path: 'app/src/main/res/values-v31/styles.xml',
      language: 'xml',
      summary: 'Splash screen Android 12+ sur fond #0B0F14 sans carré blanc autour de l’icône.',
      content: stylesV31Xml,
    },
    {
      id: 'app-gradle',
      filename: 'app/build.gradle.kts',
      path: 'app/build.gradle.kts',
      language: 'kotlin',
      summary: 'Configuration Gradle avec BuildConfig.API_BASE_URL, EncryptedSharedPreferences, Compose Material 3 et AAR.',
      content: appGradleKts,
    },
    {
      id: 'root-gradle',
      filename: 'build.gradle.kts',
      path: 'build.gradle.kts',
      language: 'kotlin',
      summary: 'Configuration Gradle racine (AGP 8.7.3, Kotlin 2.0.21, plugin Compose).',
      content: rootGradleKts,
    },
    {
      id: 'settings-gradle',
      filename: 'settings.gradle.kts',
      path: 'settings.gradle.kts',
      language: 'kotlin',
      summary: 'Déclaration des dépôts Gradle et du module :app.',
      content: settingsGradleKts,
    },
    {
      id: 'gradle-props',
      filename: 'gradle.properties',
      path: 'gradle.properties',
      language: 'xml',
      summary: 'Options JVM et AndroidX recommandées.',
      content: gradleProps,
    },
    {
      id: 'gradle-wrapper-props',
      filename: 'gradle-wrapper.properties',
      path: 'gradle/wrapper/gradle-wrapper.properties',
      language: 'xml',
      summary: 'Version Gradle 8.9 épinglée (compatible AGP 8.7.3) avec délai réseau étendu à 60 s.',
      content: gradleWrapperProps,
    },
    {
      id: 'deploy-guide',
      filename: 'DEPLOY-KJVPN.md',
      path: 'DEPLOY-KJVPN.md',
      language: 'markdown',
      summary: 'Guide pas à pas complet : VPS Xray, API Express + PM2 + Nginx HTTPS, compilation APK et stats Go.',
      content: deployGuideMd,
    },
  ];
}

async function renderIconToPng(srcUrl: string, size: number, round = false): Promise<Blob | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = srcUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (round) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
    }
    ctx.drawImage(img, 0, 0, size, size);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  } catch {
    return null;
  }
}

export async function downloadAndroidProjectZip(
  profile: VlessProfile,
  routing: RoutingConfig,
  settings: AppSettings
): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder('KJVPN');
  if (!root) return;

  const files = generateAndroidProjectFiles(profile, routing, settings);
  for (const file of files) {
    root.file(file.path, file.content);
  }
  root.file('app/libs/.gitkeep', '');

  // Embed chosen Globe Réseau (#4) launcher & in-app PNG icons across all Android densities
  const densities: Array<{ dir: string; px: number }> = [
    { dir: 'mipmap-mdpi', px: 48 },
    { dir: 'mipmap-hdpi', px: 72 },
    { dir: 'mipmap-xhdpi', px: 96 },
    { dir: 'mipmap-xxhdpi', px: 144 },
    { dir: 'mipmap-xxxhdpi', px: 192 },
  ];
  for (const d of densities) {
    const sq = await renderIconToPng(kjvpnGlobeIcon, d.px, false);
    if (sq) root.file(`app/src/main/res/${d.dir}/ic_launcher.png`, sq);
    const rd = await renderIconToPng(kjvpnGlobeIcon, d.px, true);
    if (rd) root.file(`app/src/main/res/${d.dir}/ic_launcher_round.png`, rd);
  }
  const logoPng = await renderIconToPng(kjvpnGlobeIcon, 512, false);
  if (logoPng) root.file('app/src/main/res/drawable-nodpi/kjvpn_logo.png', logoPng);

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'kjvpn-android-project.zip';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
