plugins { id("com.android.application") }
dependencies { implementation("androidx.activity:activity:1.9.0") }
android {
    namespace = "com.numa.nativeapp"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.numa.nativeapp"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "API_BASE_URL", "\"${providers.gradleProperty("apiBaseUrl").getOrElse("http://10.0.2.2:3000")}\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildTypes {
        release { signingConfig = signingConfigs.getByName("debug") }
    }
}
