# ============================================================================
# Pavaratty Parish Altar Boys — R8 / ProGuard Hardening Rules (Release Builds)
# ============================================================================

# Aggressive class & package obfuscation
-repackageclasses 'o'
-allowaccessmodification
-optimizationpasses 5

# Strip debug & verbose Android logs from release APK/AAB
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
}

# Keep Capacitor Core & Plugin Bridge (required for JS <-> Native reflection)
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Capacitor Community SQLite & SQLCipher native JNI bindings
-keep class com.getcapacitor.community.database.sqlite.** { *; }
-keep class net.sqlcipher.** { *; }
-keep class net.sqlcipher.database.** { *; }
-dontwarn net.sqlcipher.**
-dontwarn com.getcapacitor.community.database.sqlite.**

# Keep AndroidX / WebView entry points
-keep class org.pavaratty.altarboys.MainActivity { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
