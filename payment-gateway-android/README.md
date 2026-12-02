# UPI Gateway — Merchant Android App

A separate Android companion app for opening the existing UPI Gateway merchant web console.

## Features
- Shared UPI Gateway brand icon and premium dark interface.
- Configure and save the deployed dashboard's HTTPS address on-device.
- Opens the dashboard in the device browser so Firebase email/password and Google sign-in use a normal browser context.
- No passwords, Firebase tokens, provider credentials, API keys, or payment data are stored by this Android shell.
- Dashboard address is stored in app-private preferences.
- No payment processing is implemented in this Android shell.

## Current platform limitations
The connected web project currently has a test-only order API. It does not create UPI payment intents, contact banks, accept customer funds, or mark orders paid. Live payment processing requires an approved provider integration and authorized merchant onboarding. Notifications from the companion listener are not payment proof.

## Build
From this folder, run `gradle assembleDebug` with JDK 17 and Gradle 8.9, or use the repository GitHub Actions workflow.

Package: `com.upigateway.merchant`.
