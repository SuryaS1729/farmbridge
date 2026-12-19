# Keep kotlinx.serialization serializers
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt

-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.surya7314.farmer.nativeapp.**$$serializer { *; }
-keepclassmembers class com.surya7314.farmer.nativeapp.** {
    *** Companion;
}
-keepclasseswithmembers class com.surya7314.farmer.nativeapp.** {
    kotlinx.serialization.KSerializer serializer(...);
}
