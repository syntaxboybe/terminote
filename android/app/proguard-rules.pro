-keepattributes *Annotation*
-keep class com.syntaxboybe.terminote.ApkUpdateProvider { *; }
-keep class com.syntaxboybe.terminote.MainActivity$TerminoteNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
