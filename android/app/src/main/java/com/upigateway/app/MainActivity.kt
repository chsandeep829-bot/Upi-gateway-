package com.upigateway.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Card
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
import kotlinx.coroutines.withContext
import kotlinx.coroutines.tasks.await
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
    var upiPackages by remember { mutableStateOf("") }
    var providerPackages by remember { mutableStateOf("") }
    var installedApps by remember { mutableStateOf(emptyList<InstalledApp>()) }
    var showAppPicker by remember { mutableStateOf(false) }
    var showUpiTestDialog by remember { mutableStateOf(false) }
    var pickerCategory by remember { mutableStateOf("upi") }
    var pickerSelection by remember { mutableStateOf(setOf<String>()) }
    var status by remember { mutableStateOf("Sign in to connect your merchant account.") }
    var busy by remember { mutableStateOf(false) }
    val prefs = remember { context.getSharedPreferences("gateway_sources", android.content.Context.MODE_PRIVATE) }

    fun packageSet(value: String): Set<String> = value.split(",", "\n")
        .map { it.trim() }
        .filter { it.matches(Regex("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")) }
        .toSet()

    fun openAppPicker(category: String) {
        val launcherIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val apps = context.packageManager.queryIntentActivities(launcherIntent, 0)
            .mapNotNull { info ->
                val packageName = info.activityInfo?.packageName ?: return@mapNotNull null
                if (packageName == context.packageName) return@mapNotNull null
                InstalledApp(packageName, info.loadLabel(context.packageManager).toString())
            }
            .distinctBy { it.packageName }
            .sortedBy { it.label.lowercase() }
        installedApps = apps
        pickerCategory = category
        pickerSelection = packageSet(if (category == "upi") upiPackages else providerPackages)
        showAppPicker = true
    }

    LaunchedEffect(currentUser?.uid) {
        upiPackages = prefs.getStringSet("upi_packages", emptySet()).orEmpty().joinToString(", ")
        providerPackages = prefs.getStringSet("provider_packages", emptySet()).orEmpty().joinToString(", ")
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
                } catch (error: Exception) {
                    status = error.message ?: "Google sign-in failed."
                } finally { busy = false }
            }
        }
    }

    MaterialTheme {
        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Text("UPI Gateway", style = MaterialTheme.typography.headlineLarge)
                Text("One app. Two connected modules.", style = MaterialTheme.typography.bodyLarge)

                if (currentUser == null) {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Merchant sign in", style = MaterialTheme.typography.titleLarge)
                            OutlinedTextField(email, { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(password, { password = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(enabled = !busy && auth != null, onClick = {
                                    scope.launch {
                                        busy = true
                                        try {
                                            auth?.signInWithEmailAndPassword(email.trim(), password)?.await()
                                            currentUser = auth?.currentUser
                                            status = "Signed in."
                                        } catch (error: Exception) { status = error.message ?: "Sign-in failed." }
                                        finally { busy = false }
                                    }
                                }) { Text("Sign in") }
                                TextButton(enabled = !busy && auth != null, onClick = {
                                    scope.launch {
                                        busy = true
                                        try {
                                            auth?.createUserWithEmailAndPassword(email.trim(), password)?.await()
                                            currentUser = auth?.currentUser
                                            status = "Account created."
                                        } catch (error: Exception) { status = error.message ?: "Registration failed." }
                                        finally { busy = false }
                                    }
                                }) { Text("Register") }
                            }
                            Button(enabled = !busy && auth != null && !BuildConfig.GOOGLE_WEB_CLIENT_ID.startsWith("CONFIGURE_"), onClick = {
                                val options = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                                    .requestIdToken(BuildConfig.GOOGLE_WEB_CLIENT_ID)
                                    .requestEmail()
                                    .build()
                                googleLauncher.launch(GoogleSignIn.getClient(context, options).signInIntent)
                            }, modifier = Modifier.fillMaxWidth()) { Text("Continue with Google") }
                            if (auth == null) Text("Firebase app configuration is required before sign-in.")
                        }
                    }
                } else {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Payment Gateway", style = MaterialTheme.typography.titleLarge)
                            Text("Merchant dashboard, API keys, test orders, provider configuration and transaction history remain available in the web dashboard.")
                            Button(onClick = {
                                val base = BuildConfig.API_BASE_URL
                                if (!base.contains("YOUR_APP_DOMAIN")) {
                                    val intent = Intent(Intent.ACTION_VIEW, android.net.Uri.parse(base))
                                    context.startActivity(intent)
                                } else status = "Set API_BASE_URL before opening your web dashboard."
                            }) { Text("Open merchant web dashboard") }
                        }
                    }

                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Pay by UPI App", style = MaterialTheme.typography.titleLarge)
                            Text("Test-mode preview for the checkout experience. External UPI app handoff and money transfers are disabled.")
                            Button(onClick = { showUpiTestDialog = true }, modifier = Modifier.fillMaxWidth()) {
                                Text("Pay by UPI App · Test Mode")
                            }
                        }
                    }

                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Notification Listener", style = MaterialTheme.typography.titleLarge)
                            Text("Choose installed apps separately for UPI and payment-provider notifications.")
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { openAppPicker("upi") }, modifier = Modifier.weight(1f)) { Text("Choose UPI apps") }
                                Button(onClick = { openAppPicker("provider") }, modifier = Modifier.weight(1f)) { Text("Choose provider apps") }
                            }
                            OutlinedTextField(
                                upiPackages, { upiPackages = it },
                                label = { Text("UPI app package names (comma separated)") },
                                supportingText = { Text("Example format: com.example.upi") },
                                modifier = Modifier.fillMaxWidth(), minLines = 2
                            )
                            OutlinedTextField(
                                providerPackages, { providerPackages = it },
                                label = { Text("Payment-provider app package names (comma separated)") },
                                supportingText = { Text("Keep this list separate from UPI apps.") },
                                modifier = Modifier.fillMaxWidth(), minLines = 2
                            )
                            Button(enabled = !busy, onClick = {
                                val upi = packageSet(upiPackages)
                                val provider = packageSet(providerPackages) - upi
                                val deviceId = prefs.getString("device_id", null) ?: UUID.randomUUID().toString()
                                prefs.edit()
                                    .putString("device_id", deviceId)
                                    .putStringSet("upi_packages", upi)
                                    .putStringSet("provider_packages", provider)
                                    .apply()
                                scope.launch {
                                    busy = true
                                    try {
                                        val user = auth?.currentUser ?: throw Exception("Please sign in again.")
                                        val token = user.getIdToken(false).await().token ?: throw Exception("Could not get sign-in token.")
                                        syncSources(token, deviceId, upi, provider)
                                        status = "Source lists saved and synced. Grant notification access below."
                                    } catch (error: Exception) {
                                        status = error.message ?: "Source sync failed."
                                    } finally { busy = false }
                                }
                            }, modifier = Modifier.fillMaxWidth()) { Text("Save and sync source lists") }
                            Button(onClick = { context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }, modifier = Modifier.fillMaxWidth()) {
                                Text("Grant notification access in Android Settings")
                            }
                            Text("Only app package names, event category, event time and a generated event ID are sent. Notification titles and message contents are never read or uploaded.")
                        }
                    }
                    TextButton(onClick = {
                        auth?.signOut()
                        GoogleSignIn.getClient(context, GoogleSignInOptions.DEFAULT_SIGN_IN).signOut()
                        currentUser = null
                        status = "Signed out."
                    }) { Text("Sign out") }
                }

                Spacer(Modifier.height(4.dp))
                Text(status, style = MaterialTheme.typography.bodyMedium)
                if (showUpiTestDialog) {
                    AlertDialog(
                        onDismissRequest = { showUpiTestDialog = false },
                        title = { Text("UPI app payment preview") },
                        text = {
                            Text("This is a test-mode preview only. No UPI app will be opened, no payment request will be created, and no money will be transferred. A return from an app or a notification is not proof of payment.")
                        },
                        confirmButton = {
                            TextButton(onClick = { showUpiTestDialog = false }) { Text("Close preview") }
                        }
                    )
                }
                if (showAppPicker) {
                    AlertDialog(
                        onDismissRequest = { showAppPicker = false },
                        title = { Text(if (pickerCategory == "upi") "Choose UPI apps" else "Choose payment-provider apps") },
                        text = {
                            Column(Modifier.heightIn(max = 420.dp)) {
                                Text("Select only apps you explicitly want the listener to monitor.")
                                LazyColumn {
                                    items(installedApps, key = { it.packageName }) { app ->
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                                        ) {
                                            Checkbox(
                                                checked = app.packageName in pickerSelection,
                                                onCheckedChange = { checked ->
                                                    pickerSelection = if (checked) pickerSelection + app.packageName else pickerSelection - app.packageName
                                                }
                                            )
                                            Column(Modifier.padding(top = 8.dp)) {
                                                Text(app.label, style = MaterialTheme.typography.bodyMedium)
                                                Text(app.packageName, style = MaterialTheme.typography.bodySmall)
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        confirmButton = {
                            TextButton(onClick = {
                                val selected = pickerSelection.sorted().joinToString(", ")
                                if (pickerCategory == "upi") upiPackages = selected else providerPackages = selected
                                showAppPicker = false
                            }) { Text("Use selected apps") }
                        },
                        dismissButton = { TextButton(onClick = { showAppPicker = false }) { Text("Cancel") } }
                    )
                }
                Text("A notification is not proof of payment. Never use listener events to mark an order paid; require verified provider confirmation.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

private suspend fun syncSources(token: String, deviceId: String, upi: Set<String>, provider: Set<String>) {
    val payload = JSONObject()
        .put("deviceId", deviceId)
        .put("upiPackages", JSONArray(upi.toList()))
        .put("providerPackages", JSONArray(provider.toList()))
    withContext(Dispatchers.IO) {
        val connection = (URL(BuildConfig.API_BASE_URL.trimEnd('/') + "/api/notification/sources").openConnection() as HttpURLConnection)
        try {
            connection.requestMethod = "PUT"
            connection.connectTimeout = 12000
            connection.readTimeout = 12000
            connection.doOutput = true
            connection.setRequestProperty("Authorization", "Bearer " + token)
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            if (connection.responseCode !in 200..299) throw Exception("Source sync failed: HTTP " + connection.responseCode)
        } finally { connection.disconnect() }
    }
}
