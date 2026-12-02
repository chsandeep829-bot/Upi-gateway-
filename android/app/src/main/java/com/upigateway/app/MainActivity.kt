package com.upigateway.app

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

private data class InstalledApp(val packageName: String, val label: String)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (FirebaseApp.getApps(this).isEmpty() && !BuildConfig.FIREBASE_API_KEY.startsWith("CONFIGURE_")) {
            val options = FirebaseOptions.Builder()
                .setApiKey(BuildConfig.FIREBASE_API_KEY)
                .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                .setGcmSenderId(BuildConfig.FIREBASE_SENDER_ID)
                .build()
            FirebaseApp.initializeApp(this, options)
        }
        setContent { GatewayApp() }
    }
}

@androidx.compose.runtime.Composable
private fun GatewayApp() {
    val context = LocalContext.current
    val auth = remember { if (FirebaseApp.getApps(context).isNotEmpty()) FirebaseAuth.getInstance() else null }
    val scope = rememberCoroutineScope()
    var currentUser by remember { mutableStateOf(auth?.currentUser) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var installedApps by remember { mutableStateOf(emptyList<InstalledApp>()) }
    var upiSelected by remember { mutableStateOf(setOf<String>()) }
    var providerSelected by remember { mutableStateOf(setOf<String>()) }
    var status by remember { mutableStateOf("Sign in to connect your merchant account.") }
    var busy by remember { mutableStateOf(false) }
    val prefs = remember { context.getSharedPreferences("gateway_sources", android.content.Context.MODE_PRIVATE) }

    fun loadApps() {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val resolved = context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL)
        installedApps = resolved.mapNotNull { item ->
            val packageName = item.activityInfo?.packageName ?: return@mapNotNull null
            if (packageName == context.packageName) return@mapNotNull null
            InstalledApp(packageName, item.loadLabel(context.packageManager).toString())
        }.distinctBy { it.packageName }.sortedBy { it.label.lowercase() }
    }

    LaunchedEffect(currentUser?.uid) {
        upiSelected = prefs.getStringSet("upi_packages", emptySet()).orEmpty().toSet()
        providerSelected = prefs.getStringSet("provider_packages", emptySet()).orEmpty().toSet()
        if (currentUser != null) loadApps()
    }

    val googleLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK && auth != null) {
            scope.launch {
                busy = true
                try {
                    val account = GoogleSignIn.getSignedInAccountFromIntent(result.data).await()
                    val credential = GoogleAuthProvider.getCredential(account.idToken, null)
                    auth.signInWithCredential(credential).await()
                    currentUser = auth.currentUser
                    status = "Google sign-in successful."
                } catch (error: Exception) { status = error.message ?: "Google sign-in failed." }
                finally { busy = false }
            }
        }
    }

    MaterialTheme {
        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(Modifier.fillMaxSize().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("UPI Gateway", style = MaterialTheme.typography.headlineLarge)
                Text("Merchant dashboard + notification activity", style = MaterialTheme.typography.bodyLarge)
                if (currentUser == null) {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Merchant sign in", style = MaterialTheme.typography.titleLarge)
                            OutlinedTextField(email, { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(password, { password = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(enabled = !busy && auth != null, onClick = {
                                    scope.launch { busy = true; try {
                                        auth?.signInWithEmailAndPassword(email.trim(), password)?.await()
                                        currentUser = auth?.currentUser; status = "Signed in."
                                    } catch (e: Exception) { status = e.message ?: "Sign-in failed." } finally { busy = false } }
                                }) { Text("Sign in") }
                                TextButton(enabled = !busy && auth != null, onClick = {
                                    scope.launch { busy = true; try {
                                        auth?.createUserWithEmailAndPassword(email.trim(), password)?.await()
                                        currentUser = auth?.currentUser; status = "Account created."
                                    } catch (e: Exception) { status = e.message ?: "Registration failed." } finally { busy = false } }
                                }) { Text("Register") }
                            }
                            Button(enabled = !busy && auth != null && !BuildConfig.GOOGLE_WEB_CLIENT_ID.startsWith("CONFIGURE_"), onClick = {
                                val options = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                                    .requestIdToken(BuildConfig.GOOGLE_WEB_CLIENT_ID).requestEmail().build()
                                googleLauncher.launch(GoogleSignIn.getClient(context, options).signInIntent)
                            }, modifier = Modifier.fillMaxWidth()) { Text("Continue with Google") }
                            if (auth == null) Text("Firebase Android configuration is required.")
                        }
                    }
                } else {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Payment Gateway", style = MaterialTheme.typography.titleLarge)
                            Text("Use the web dashboard for payment links, API credentials and merchant management.")
                            Button(onClick = {
                                val base = BuildConfig.API_BASE_URL
                                if (base.startsWith("https://")) context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(base)))
                                else status = "Configure the HTTPS dashboard URL."
                            }) { Text("Open merchant dashboard") }
                        }
                    }
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Choose notification apps", style = MaterialTheme.typography.titleLarge)
                            Text("Select only apps whose notifications you want to monitor. Assign each app to one category.")
                            OutlinedTextField(search, { search = it }, label = { Text("Search installed apps") }, modifier = Modifier.fillMaxWidth())
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { loadApps() }) { Text("Refresh apps") }
                                Button(onClick = { context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }) { Text("Grant notification access") }
                            }
                            LazyColumn(modifier = Modifier.fillMaxWidth().weight(1f, fill = false)) {
                                items(installedApps.filter { it.label.contains(search, true) || it.packageName.contains(search, true) }) { app ->
                                    val upi = app.packageName in upiSelected
                                    val provider = app.packageName in providerSelected
                                    Card(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                                        Column(Modifier.padding(10.dp)) {
                                            Text(app.label, style = MaterialTheme.typography.titleMedium)
                                            Text(app.packageName, style = MaterialTheme.typography.bodySmall)
                                            Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                                                Checkbox(checked = upi, onCheckedChange = { checked ->
                                                    upiSelected = if (checked) upiSelected + app.packageName else upiSelected - app.packageName
                                                    if (checked) providerSelected = providerSelected - app.packageName
                                                })
                                                Text("UPI app")
                                                Checkbox(checked = provider, onCheckedChange = { checked ->
                                                    providerSelected = if (checked) providerSelected + app.packageName else providerSelected - app.packageName
                                                    if (checked) upiSelected = upiSelected - app.packageName
                                                })
                                                Text("Payment provider")
                                            }
                                        }
                                    }
                                }
                            }
                            Button(enabled = !busy, onClick = {
                                val deviceId = prefs.getString("device_id", null) ?: UUID.randomUUID().toString()
                                prefs.edit().putString("device_id", deviceId)
                                    .putStringSet("upi_packages", upiSelected)
                                    .putStringSet("provider_packages", providerSelected).apply()
                                scope.launch {
                                    busy = true
                                    try {
                                        val user = auth?.currentUser ?: throw Exception("Please sign in again.")
                                        val token = user.getIdToken(false).await().token ?: throw Exception("Could not get sign-in token.")
                                        syncSources(token, deviceId, upiSelected, providerSelected)
                                        status = "Selected apps saved and connected to your merchant account."
                                    } catch (e: Exception) { status = e.message ?: "Source sync failed." }
                                    finally { busy = false }
                                }
                            }, modifier = Modifier.fillMaxWidth()) { Text("Save and sync selected apps") }
                            Text("Only app package, event category, event timestamp and a generated event ID are uploaded. Notification titles and message previews are never read or uploaded.")
                        }
                    }
                    TextButton(onClick = { auth?.signOut(); currentUser = null; status = "Signed out." }) { Text("Sign out") }
                }
                Text(status, style = MaterialTheme.typography.bodyMedium)
                Text("Notification activity is informational only. It cannot verify payment or mark an order paid.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

private suspend fun syncSources(token: String, deviceId: String, upi: Set<String>, provider: Set<String>) {
    val payload = JSONObject().put("deviceId", deviceId)
        .put("upiPackages", JSONArray(upi.toList()))
        .put("providerPackages", JSONArray(provider.toList()))
    withContext(Dispatchers.IO) {
        val base = BuildConfig.API_BASE_URL.trimEnd('/')
        require(base.startsWith("https://")) { "API_BASE_URL must use HTTPS." }
        val connection = URL("$base/api/notification/sources").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "PUT"
            connection.connectTimeout = 12000
            connection.readTimeout = 12000
            connection.doOutput = true
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            if (connection.responseCode !in 200..299) throw Exception("Could not sync selected apps: HTTP ${connection.responseCode}")
        } finally { connection.disconnect() }
    }
}
