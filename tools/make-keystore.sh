#!/usr/bin/env bash
# Run ONCE. Creates your Play Store signing key. BACK UP the .jks file and password — losing them means you can never update the app.
keytool -genkeypair -v -keystore altarboys-release.jks -alias altarboys -keyalg RSA -keysize 2048 -validity 10000
