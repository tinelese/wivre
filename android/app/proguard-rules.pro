# WebView bridge APIs are deliberately absent. Keep AndroidX WebKit feature checks intact.
-keep class androidx.webkit.** { *; }
# JNI entry points use the fully qualified service and method names.
-keep class io.github.tinelese.wivre.GatewayService { native <methods>; }
