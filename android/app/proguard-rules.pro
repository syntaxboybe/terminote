# Keep TerminoteNative JavaScript bridge methods
-keepclassmembers class com.syntaxboybe.terminote.MainActivity$TerminoteNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
