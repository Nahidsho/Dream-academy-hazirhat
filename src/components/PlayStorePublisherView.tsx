import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Key,
  Layers,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { PlayStoreAppConfig, TenantSchoolRecord } from '../types/erp';
import { apiRequest } from '../utils/format';

interface PlayStorePublisherViewProps {
  token: string;
  schools: TenantSchoolRecord[];
  platformDomain?: string;
}

export const PlayStorePublisherView: React.FC<PlayStorePublisherViewProps> = ({
  token,
  schools,
  platformDomain,
}) => {
  const [selectedRole, setSelectedRole] = useState<'parent' | 'teacher' | 'all'>('parent');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    schools[0]?.id || 'all'
  );
  const [configs, setConfigs] = useState<PlayStoreAppConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [assetLinksStatus, setAssetLinksStatus] = useState<{
    checked: boolean;
    ok: boolean;
    data?: any;
    error?: string;
  } | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  // Active school object
  const activeSchool = useMemo(() => {
    return schools.find((s) => s.id === selectedSchoolId) || schools[0];
  }, [schools, selectedSchoolId]);

  const schoolName = activeSchool?.name || 'Dream Academy Hazirhat';
  const schoolSlug =
    activeSchool?.subdomain || activeSchool?.code || 'dreamacademy';
  const cleanDomain = (
    platformDomain || window.location.hostname
  ).replace(/^https?:\/\//, '');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
    showToast('Copied to clipboard!');
  };

  // Load configs from server
  const loadConfigs = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ configs: PlayStoreAppConfig[] }>(
        '/api/super-admin/playstore-config',
        {},
        token
      );
      if (res && res.configs && res.configs.length > 0) {
        setConfigs(res.configs);
      } else {
        // Init default configurations
        setConfigs(generateDefaultConfigs());
      }
    } catch {
      setConfigs(generateDefaultConfigs());
    } finally {
      setLoading(false);
    }
  };

  const generateDefaultConfigs = (): PlayStoreAppConfig[] => {
    const pkgPrefix = `com.${schoolSlug.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
    return [
      {
        id: 'parent-app',
        targetRole: 'parent',
        schoolId: activeSchool?.id || 'all',
        appName: `${schoolName} Parent App`,
        shortName: 'Parent App',
        packageName: `${pkgPrefix}.parent`,
        startUrl: `/?role=parent`,
        themeColor: '#1e3a8a',
        backgroundColor: '#f8fafc',
        versionName: '1.0.0',
        versionCode: 1,
        sha256Fingerprints: [
          '14:6D:E9:44:C4:B9:71:98:A1:FE:52:4B:05:37:85:63:40:E1:AC:61:A1:36:72:93:30:E3:41:CA:CE:12:4C:E0',
        ],
        lastUpdated: new Date().toISOString(),
      },
      {
        id: 'teacher-app',
        targetRole: 'teacher',
        schoolId: activeSchool?.id || 'all',
        appName: `${schoolName} Staff & Teacher`,
        shortName: 'Teacher App',
        packageName: `${pkgPrefix}.teacher`,
        startUrl: `/?role=teacher`,
        themeColor: '#0f766e',
        backgroundColor: '#f8fafc',
        versionName: '1.0.0',
        versionCode: 1,
        sha256Fingerprints: [
          '14:6D:E9:44:C4:B9:71:98:A1:FE:52:4B:05:37:85:63:40:E1:AC:61:A1:36:72:93:30:E3:41:CA:CE:12:4C:E0',
        ],
        lastUpdated: new Date().toISOString(),
      },
      {
        id: 'school-app',
        targetRole: 'all',
        schoolId: activeSchool?.id || 'all',
        appName: `${schoolName} ERP`,
        shortName: 'School ERP',
        packageName: `${pkgPrefix}.schoolerp`,
        startUrl: `/`,
        themeColor: '#3c8dbc',
        backgroundColor: '#f8fafc',
        versionName: '1.0.0',
        versionCode: 1,
        sha256Fingerprints: [
          '14:6D:E9:44:C4:B9:71:98:A1:FE:52:4B:05:37:85:63:40:E1:AC:61:A1:36:72:93:30:E3:41:CA:CE:12:4C:E0',
        ],
        lastUpdated: new Date().toISOString(),
      },
    ];
  };

  useEffect(() => {
    loadConfigs();
  }, [token]);

  // Active form configuration for selectedRole
  const currentConfig = useMemo(() => {
    const found = configs.find((c) => c.targetRole === selectedRole);
    if (found) return found;
    const defaults = generateDefaultConfigs();
    return defaults.find((c) => c.targetRole === selectedRole) || defaults[0];
  }, [configs, selectedRole]);

  const updateCurrentConfig = (patch: Partial<PlayStoreAppConfig>) => {
    setConfigs((prev) => {
      const idx = prev.findIndex((c) => c.targetRole === selectedRole);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch, lastUpdated: new Date().toISOString() };
        return next;
      } else {
        return [
          ...prev,
          {
            ...currentConfig,
            ...patch,
            lastUpdated: new Date().toISOString(),
          },
        ];
      }
    });
  };

  const handleSaveConfigs = async () => {
    setSaving(true);
    try {
      await apiRequest(
        '/api/super-admin/playstore-config',
        {
          method: 'PUT',
          body: JSON.stringify({ configs }),
        },
        token
      );
      showToast('Play Store configurations & Digital Asset Links saved!');
      checkAssetLinks();
    } catch (err: any) {
      showToast(err.message || 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  // Test live /.well-known/assetlinks.json
  const checkAssetLinks = async () => {
    try {
      const res = await fetch('/.well-known/assetlinks.json');
      if (res.ok) {
        const json = await res.json();
        setAssetLinksStatus({ checked: true, ok: true, data: json });
      } else {
        setAssetLinksStatus({
          checked: true,
          ok: false,
          error: `HTTP ${res.status}: ${res.statusText}`,
        });
      }
    } catch (err: any) {
      setAssetLinksStatus({
        checked: true,
        ok: false,
        error: err.message || 'Network error',
      });
    }
  };

  // Download complete Android Studio TWA Project (.ZIP)
  const handleDownloadAndroidProject = async () => {
    setDownloadingZip(true);
    try {
      const zip = new JSZip();
      const cfg = currentConfig;
      const appHost = window.location.host;
      const appScheme = window.location.protocol.replace(':', '');

      // 1. twa-manifest.json (Official Google Bubblewrap standard)
      const twaManifest = {
        packageId: cfg.packageName,
        host: appHost,
        name: cfg.appName,
        launcherName: cfg.shortName,
        themeColor: cfg.themeColor,
        navigationColor: cfg.themeColor,
        backgroundColor: cfg.backgroundColor,
        startUrl: cfg.startUrl,
        iconUrl: `${window.location.origin}/pwa-512x512.png`,
        maskableIconUrl: `${window.location.origin}/pwa-maskable-512x512.png`,
        appVersionName: cfg.versionName,
        appVersionCode: cfg.versionCode,
        enableNotifications: true,
        shortcuts: [
          {
            name: `${cfg.shortName} Home`,
            short_name: 'Home',
            url: cfg.startUrl,
            icon: 'icon',
          },
        ],
        generatorApp: 'Dream Academy Play Store Publisher',
        webManifestUrl: `${window.location.origin}/manifest.webmanifest`,
        fallbackType: 'customtabs',
        features: {
          locationDelegation: { enabled: true },
          playBilling: { enabled: false },
        },
        alphaDependencies: { enabled: false },
        signingKey: {
          path: './android.keystore',
          alias: 'android',
        },
      };

      zip.file('twa-manifest.json', JSON.stringify(twaManifest, null, 2));

      // 2. Android Studio root build.gradle
      const rootBuildGradle = `// Top-level build file for Android Studio
buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath 'com.android.tools.build:gradle:8.2.2'
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

task clean(type: Delete) {
    delete rootProject.buildDir
}
`;
      zip.file('build.gradle', rootBuildGradle);

      // 3. settings.gradle
      const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${cfg.shortName.replace(/[^a-zA-Z0-9]/g, '')}"
include ':app'
`;
      zip.file('settings.gradle', settingsGradle);

      // 4. app/build.gradle
      const appBuildGradle = `plugins {
    id 'com.android.application'
}

android {
    namespace '${cfg.packageName}'
    compileSdk 34

    defaultConfig {
        applicationId "${cfg.packageName}"
        minSdk 21
        targetSdk 34
        versionCode ${cfg.versionCode}
        versionName "${cfg.versionName}"

        manifestPlaceholders = [
            hostName: "${appHost}",
            defaultUrl: "https://${appHost}${cfg.startUrl}",
            launcherName: "${cfg.shortName}",
            assetStatements: '[{ \\"relation\\": [\\"delegate_permission/common.handle_all_urls\\"], \\"target\\": {\\"namespace\\": \\"android_app\\", \\"package_name\\": \\"${cfg.packageName}\\", \\"sha256_cert_fingerprints\\": [\\"${cfg.sha256Fingerprints[0] || ''}\\"]}}]'
        ]
    }

    buildTypes {
        release {
            minifyEnabled true
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }
    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation 'com.google.androidbrowserhelper:androidbrowserhelper:2.5.0'
}
`;
      zip.file('app/build.gradle', appBuildGradle);

      // 5. app/src/main/AndroidManifest.xml
      const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${cfg.packageName}">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="${cfg.appName}"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.LauncherActivity">

        <meta-data
            android:name="asset_statements"
            android:value="\${assetStatements}" />

        <activity
            android:name="com.google.androidbrowserhelper.trusted.LauncherActivity"
            android:label="${cfg.shortName}"
            android:exported="true">

            <meta-data
                android:name="android.support.customtabs.trusted.DEFAULT_URL"
                android:value="\${defaultUrl}" />

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data
                    android:scheme="https"
                    android:host="\${hostName}"
                    android:pathPrefix="/" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;
      zip.file('app/src/main/AndroidManifest.xml', manifestXml);

      // 6. res/values/strings.xml & colors.xml & styles.xml
      zip.file(
        'app/src/main/res/values/strings.xml',
        `<resources>\n    <string name="app_name">${cfg.appName}</string>\n</resources>`
      );
      zip.file(
        'app/src/main/res/values/colors.xml',
        `<resources>\n    <color name="colorPrimary">${cfg.themeColor}</color>\n    <color name="colorBackground">${cfg.backgroundColor}</color>\n</resources>`
      );
      zip.file(
        'app/src/main/res/values/styles.xml',
        `<resources>\n    <style name="Theme.LauncherActivity" parent="android:Theme.Translucent.NoTitleBar">\n        <item name="android:windowBackground">@color/colorBackground</item>\n    </style>\n</resources>`
      );

      // 7. assetlinks.json
      const assetlinksContent = [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: cfg.packageName,
            sha256_cert_fingerprints: cfg.sha256Fingerprints,
          },
        },
      ];
      zip.file('assetlinks.json', JSON.stringify(assetlinksContent, null, 2));

      // 8. Fetch public icons to include in zip
      try {
        const icon192Res = await fetch('/pwa-192x192.png');
        if (icon192Res.ok) {
          const blob192 = await icon192Res.blob();
          zip.file('app/src/main/res/mipmap-hdpi/ic_launcher.png', blob192);
          zip.file('app/src/main/res/mipmap-hdpi/ic_launcher_round.png', blob192);
        }
        const icon512Res = await fetch('/pwa-512x512.png');
        if (icon512Res.ok) {
          const blob512 = await icon512Res.blob();
          zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', blob512);
          zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png', blob512);
          zip.file('playstore-512x512-icon.png', blob512);
        }
      } catch (iconErr) {
        console.warn('Icon pack fetch fallback:', iconErr);
      }

      // 9. Comprehensive README guide for Super Admin
      const publishGuide = `# ${cfg.appName} — Google Play Store Publishing Guide

Generated for: **${schoolName}**
Target App Role: **${cfg.targetRole.toUpperCase()}**
Package ID: \`${cfg.packageName}\`
Target URL: \`https://${appHost}${cfg.startUrl}\`

---

## ⚡ Method 1: Instant CLI Build with Google Bubblewrap (Fastest)

1. Open your computer terminal and install Bubblewrap CLI:
   \`\`\`bash
   npm install -g @bubblewrap/cli
   \`\`\`

2. Navigate to this folder where \`twa-manifest.json\` is located:
   \`\`\`bash
   cd ${cfg.packageName}
   \`\`\`

3. Build the signed Google Play App Bundle (\`.aab\`):
   \`\`\`bash
   bubblewrap build
   \`\`\`
   *This outputs \`app-release-bundle.aab\`, ready to upload to Google Play Console!*

---

## 🛠️ Method 2: Open in Android Studio

1. Open **Android Studio** and choose **"Open"** -> select this extracted project folder.
2. Allow Gradle to sync dependencies automatically.
3. In the top menu, click **Build > Generate Signed Bundle / APK...**
4. Select **Android App Bundle (.aab)** and choose or create your Keystore (.jks).
5. Android Studio compiles the production \`.aab\` file in \`app/release/\`.

---

## 🚀 Google Play Store Console Upload Steps

1. Log in to [Google Play Console](https://play.google.com/console).
2. Click **Create App**:
   - **App Name:** \`${cfg.appName}\`
   - **Default Language:** English (United States or India)
   - **App or Game:** App
   - **Free or Paid:** Free
3. Under **Production > Create new release**, upload your \`.aab\` file.
4. Copy the **SHA-256 certificate fingerprint** from:
   *Play Console > Setup > App Integrity > App signing key certificate*
5. Paste that fingerprint into your **Super Admin Play Store Publisher** tab in the School ERP and click **Save**.
6. Once verified, Google Play will approve the app, and parents/teachers can install it from the Play Store!
`;
      zip.file('PLAYSTORE_PUBLISH_GUIDE.md', publishGuide);

      // Generate the ZIP blob and trigger browser download
      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cfg.packageName}_PlayStore_Project.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast(`Downloaded Play Store project for ${cfg.appName}!`);
    } catch (err: any) {
      console.error('ZIP generation error:', err);
      showToast('Error generating ZIP package.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const bubblewrapCommand = `npx @bubblewrap/cli init --manifest=https://${window.location.host}/manifest.webmanifest\nnpx @bubblewrap/cli build`;

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700 animate-fade-in">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hero Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 text-white rounded-2xl p-6 shadow-sm border border-slate-800 relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold border border-blue-400/30">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Google Play Store App Packaging &amp; Verification</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Publish Parent &amp; Teacher Apps on Google Play Store
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Generate native Android App Bundles (.aab), configure verified Digital Asset Links (assetlinks.json), and download complete Android Studio projects for any school tenant.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveConfigs}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadAndroidProject}
              disabled={downloadingZip}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingZip ? 'Packaging...' : 'Download Android Studio (.ZIP)'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Target App Selector Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Target Application:
          </span>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setSelectedRole('parent')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 ${
                selectedRole === 'parent'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Parent App</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedRole('teacher')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 ${
                selectedRole === 'teacher'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Teacher App</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedRole('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 ${
                selectedRole === 'all'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Unified School App</span>
            </button>
          </div>
        </div>

        {/* School Tenant Selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-600">School Tenant:</span>
          <select
            value={selectedSchoolId}
            onChange={(e) => {
              setSelectedSchoolId(e.target.value);
              const sch = schools.find((s) => s.id === e.target.value);
              if (sch) {
                const slug = sch.subdomain || sch.code || 'school';
                const prefix = `com.${slug.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
                updateCurrentConfig({
                  schoolId: sch.id,
                  appName: `${sch.name} ${selectedRole === 'parent' ? 'Parent App' : selectedRole === 'teacher' ? 'Staff & Teacher' : 'ERP'}`,
                  packageName: `${prefix}.${selectedRole}`,
                });
              }
            }}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-blue-600 min-w-[200px]"
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code || s.id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: App Metadata Form (7 Cols) */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  {selectedRole === 'parent'
                    ? 'Parent App Metadata & Package'
                    : selectedRole === 'teacher'
                    ? 'Teacher & Staff App Metadata'
                    : 'Unified School App Metadata'}
                </h3>
                <p className="text-xs text-slate-500">
                  Configure the Android Package details that will appear on Google Play Store.
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                {currentConfig.packageName}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* App Name */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">App Name (Play Store Title):</label>
                <input
                  type="text"
                  value={currentConfig.appName}
                  onChange={(e) => updateCurrentConfig({ appName: e.target.value })}
                  placeholder="e.g. Dream Academy Parent App"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-medium"
                />
              </div>

              {/* Launcher Short Name */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Launcher Name (Home Screen):</label>
                <input
                  type="text"
                  value={currentConfig.shortName}
                  maxLength={15}
                  onChange={(e) => updateCurrentConfig({ shortName: e.target.value })}
                  placeholder="e.g. Dream Parent"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-medium"
                />
              </div>

              {/* Package ID */}
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">
                    Android Application ID / Package Name:
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Must be unique on Google Play
                  </span>
                </div>
                <input
                  type="text"
                  value={currentConfig.packageName}
                  onChange={(e) =>
                    updateCurrentConfig({
                      packageName: e.target.value.toLowerCase().replace(/[^a-z0-9.]/g, ''),
                    })
                  }
                  placeholder="e.g. com.dreamacademy.parent"
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-blue-600"
                />
              </div>

              {/* Start URL */}
              <div className="space-y-1 sm:col-span-2">
                <label className="font-semibold text-slate-700">
                  Target Start Path (Opens directly to Portal):
                </label>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-2 bg-slate-100 border border-slate-300 rounded-lg text-slate-500 font-mono text-[11px] shrink-0">
                    https://{window.location.host}
                  </span>
                  <input
                    type="text"
                    value={currentConfig.startUrl}
                    onChange={(e) => updateCurrentConfig({ startUrl: e.target.value })}
                    className="flex-1 px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-blue-600"
                  />
                </div>
              </div>

              {/* Version Name */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Version Name:</label>
                <input
                  type="text"
                  value={currentConfig.versionName}
                  onChange={(e) => updateCurrentConfig({ versionName: e.target.value })}
                  placeholder="1.0.0"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-mono"
                />
              </div>

              {/* Version Code */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Version Code (Integer):</label>
                <input
                  type="number"
                  min="1"
                  value={currentConfig.versionCode}
                  onChange={(e) =>
                    updateCurrentConfig({ versionCode: Number(e.target.value) || 1 })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-mono"
                />
              </div>

              {/* Theme Color */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Status Bar Color (Theme):</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={currentConfig.themeColor}
                    onChange={(e) => updateCurrentConfig({ themeColor: e.target.value })}
                    className="w-9 h-9 p-0.5 border border-slate-300 rounded-lg cursor-pointer"
                  />
                  <input
                    type="text"
                    value={currentConfig.themeColor}
                    onChange={(e) => updateCurrentConfig({ themeColor: e.target.value })}
                    className="flex-1 px-3 py-2 font-mono border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              {/* Background Color */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Splash Background:</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={currentConfig.backgroundColor}
                    onChange={(e) => updateCurrentConfig({ backgroundColor: e.target.value })}
                    className="w-9 h-9 p-0.5 border border-slate-300 rounded-lg cursor-pointer"
                  />
                  <input
                    type="text"
                    value={currentConfig.backgroundColor}
                    onChange={(e) => updateCurrentConfig({ backgroundColor: e.target.value })}
                    className="flex-1 px-3 py-2 font-mono border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Digital Asset Links (assetlinks.json) Management */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-amber-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  Google Play SHA-256 Fingerprints &amp; Digital Asset Links
                </h3>
              </div>
              <button
                type="button"
                onClick={checkAssetLinks}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Test Live /.well-known/assetlinks.json</span>
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Google Play Console requires this domain to serve <code className="text-blue-700 font-mono">/.well-known/assetlinks.json</code> with your app&apos;s SHA-256 signing fingerprint. This completely hides the browser address bar in the Play Store app.
            </p>

            {/* Live Endpoint Status */}
            {assetLinksStatus && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                  assetLinksStatus.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {assetLinksStatus.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="font-bold">
                    {assetLinksStatus.ok
                      ? 'Live Digital Asset Links Verified (HTTP 200 OK)!'
                      : 'Endpoint Error:'}
                  </span>
                  <div className="text-[11px] mt-0.5 font-mono">
                    {assetLinksStatus.ok
                      ? `Served at ${window.location.origin}/.well-known/assetlinks.json with ${assetLinksStatus.data?.length || 0} package declaration(s).`
                      : assetLinksStatus.error}
                  </div>
                </div>
              </div>
            )}

            {/* Fingerprints Editor */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700">
                SHA-256 Fingerprints (From Google Play Console):
              </label>
              {(currentConfig.sha256Fingerprints || []).map((fp, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={fp}
                    onChange={(e) => {
                      const updated = [...(currentConfig.sha256Fingerprints || [])];
                      updated[idx] = e.target.value.trim().toUpperCase();
                      updateCurrentConfig({ sha256Fingerprints: updated });
                    }}
                    placeholder="14:6D:E9:44:C4:B9:71:98:A1:FE:52:4B:05:37:85:63:..."
                    className="flex-1 px-3 py-1.5 font-mono text-xs border border-slate-300 rounded-lg focus:outline-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (currentConfig.sha256Fingerprints || []).filter(
                        (_, i) => i !== idx
                      );
                      updateCurrentConfig({ sha256Fingerprints: updated });
                    }}
                    className="p-2 text-slate-400 hover:text-red-600 transition-colors"
                    title="Remove fingerprint"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() => {
                  const updated = [
                    ...(currentConfig.sha256Fingerprints || []),
                    '',
                  ];
                  updateCurrentConfig({ sha256Fingerprints: updated });
                }}
                className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 pt-1"
              >
                + Add Another SHA-256 Fingerprint
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Google Play Preview & CLI Tools (5 Cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Visual Phone Mockup of the App */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <h3 className="font-bold text-sm text-slate-900 border-b pb-2 flex items-center justify-between">
              <span>Google Play Store Listing Card</span>
              <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-semibold border border-emerald-200">
                Play Store Ready
              </span>
            </h3>

            <div className="flex items-center gap-3.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <img
                src="/pwa-192x192.png"
                alt="App Icon"
                className="w-16 h-16 rounded-2xl shadow-xs border border-slate-300 object-cover bg-white"
              />
              <div className="min-w-0 flex-1">
                <h4 className="font-bold text-sm text-slate-900 truncate">
                  {currentConfig.appName}
                </h4>
                <div className="text-xs text-emerald-700 font-semibold truncate">
                  {schoolName}
                </div>
                <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                  {currentConfig.packageName}
                </div>
                <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-600 font-medium">
                  <span className="bg-slate-200 px-1.5 py-0.5 rounded">Education</span>
                  <span>Rated 3+</span>
                  <span>Free</span>
                </div>
              </div>
            </div>

            {/* Quick Action Download Buttons */}
            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={handleDownloadAndroidProject}
                disabled={downloadingZip}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Android Studio Project (.ZIP)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  copyToClipboard(
                    bubblewrapCommand,
                    'bubblewrap-cmd'
                  )
                }
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors"
              >
                {copiedKey === 'bubblewrap-cmd' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy Bubblewrap CLI Build Command</span>
              </button>
            </div>
          </div>

          {/* Step-by-Step Play Store Checklist */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
            <h3 className="font-bold text-sm text-slate-900 border-b pb-2 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-700" />
              <span>Google Play Store Publishing Checklist</span>
            </h3>

            <div className="space-y-3 text-xs text-slate-600">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center text-[10px] shrink-0 mt-0.5">
                  1
                </span>
                <div>
                  <strong className="text-slate-800">Create Play Console Account:</strong>
                  <p className="text-[11px] text-slate-500">
                    Register at{' '}
                    <a
                      href="https://play.google.com/console"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline"
                    >
                      play.google.com/console
                    </a>{' '}
                    (Google $25 one-time registration).
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center text-[10px] shrink-0 mt-0.5">
                  2
                </span>
                <div>
                  <strong className="text-slate-800">Click &ldquo;Download Android Studio (.ZIP)&rdquo;:</strong>
                  <p className="text-[11px] text-slate-500">
                    Unzip and open in Android Studio, or run <code className="bg-slate-100 px-1 font-mono">bubblewrap build</code> to generate the signed <code className="font-mono">.aab</code> bundle.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center text-[10px] shrink-0 mt-0.5">
                  3
                </span>
                <div>
                  <strong className="text-slate-800">Add SHA-256 Fingerprint:</strong>
                  <p className="text-[11px] text-slate-500">
                    Copy the signing fingerprint from Play Console &gt; App Integrity into this panel and click Save.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-[10px] shrink-0 mt-0.5">
                  4
                </span>
                <div>
                  <strong className="text-slate-800">Publish &amp; Roll Out:</strong>
                  <p className="text-[11px] text-slate-500">
                    Upload the <code className="font-mono">.aab</code> file to Production. Google reviews and publishes within 24-48 hours!
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
