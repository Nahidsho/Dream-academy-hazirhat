import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Key,
  Layers,
  Package,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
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

type AppRole = 'parent' | 'teacher' | 'all';
type PublishStatus = 'Draft' | 'Testing' | 'In Review' | 'Published';

const ROLE_META: Record<
  AppRole,
  {
    label: string;
    subtitle: string;
    highlights: string;
    defaultTheme: string;
  }
> = {
  parent: {
    label: 'Parent App',
    subtitle: 'Attendance, Exam Marks & Online Fee Pay',
    highlights: 'Parents check daily attendance, report cards & pay fees via Razorpay/PhonePe/UPI',
    defaultTheme: '#1e3a8a',
  },
  teacher: {
    label: 'Teacher App',
    subtitle: 'Take Attendance, Submit Marks & Salary',
    highlights: 'Teachers mark class attendance, upload subject marks & view payroll slips',
    defaultTheme: '#0f766e',
  },
  all: {
    label: 'Unified School App',
    subtitle: 'Complete Campus ERP Portal',
    highlights: 'All-in-one Android launcher for Admins, Teachers, Parents & Students',
    defaultTheme: '#1e293b',
  },
};

function escapeXml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildDefaultConfig(
  school: TenantSchoolRecord | undefined,
  role: AppRole,
  origin: string
): PlayStoreAppConfig {
  const schoolId = school?.id || 'SCH-001';
  const schoolName = school?.name || 'Dream Academy Hazirhat';
  const slug = (school?.subdomain || school?.code || schoolId).toLowerCase();
  const pkgSlug = slug.replace(/[^a-z0-9]/g, '') || 'schoolerp';
  const roleSuffix = role === 'all' ? 'schoolerp' : role;
  const startUrl =
    role === 'all'
      ? `/?school=${encodeURIComponent(slug)}`
      : `/?school=${encodeURIComponent(slug)}&role=${role}&portal=login`;

  const shortDesc =
    role === 'parent'
      ? 'Check attendance, exam marks & pay school fees online via UPI.'
      : role === 'teacher'
      ? 'Mark class attendance, submit exam marks & manage class notices.'
      : 'Complete school management, parent, teacher & fee ERP portal.';

  const fullDesc =
    role === 'parent'
      ? `${schoolName} Official Parent App gives parents and guardians instant access to:\n• Daily student attendance alerts and monthly summary\n• Subject-wise exam marks, merit results & admit cards\n• Instant online school fee & admission fee payment via Razorpay, PhonePe, Paytm & UPI\n• Official school notices and fee demand receipts`
      : role === 'teacher'
      ? `${schoolName} Official Teacher & Staff App helps faculty manage daily academic tasks:\n• One-tap daily student attendance marking\n• Fast subject-wise exam mark entry & live marksheet sync\n• Class student directory & parent contact details\n• Monthly salary slips and staff announcements`
      : `${schoolName} Official Mobile ERP connects administrators, teachers, parents, and students in a single verified Android application.`;

  return {
    id: `${schoolId}-${role}`,
    targetRole: role,
    schoolId,
    appName:
      role === 'parent'
        ? `${schoolName} Parent App`
        : role === 'teacher'
        ? `${schoolName} Teacher App`
        : `${schoolName} ERP`,
    shortName:
      role === 'parent' ? 'Parent App' : role === 'teacher' ? 'Teacher App' : 'School ERP',
    packageName: `com.${pkgSlug}.${roleSuffix}`,
    startUrl,
    themeColor: ROLE_META[role].defaultTheme,
    backgroundColor: '#f8fafc',
    versionName: '1.0.0',
    versionCode: 1,
    sha256Fingerprints: [],
    shortDescription: shortDesc.slice(0, 80),
    fullDescription: fullDesc,
    publishStatus: 'Draft',
    playStoreUrl: '',
    privacyPolicyUrl: `${origin}/api/public/privacy-policy?school=${encodeURIComponent(slug)}`,
    lastUpdated: new Date().toISOString(),
  };
}

export const PlayStorePublisherView: React.FC<PlayStorePublisherViewProps> = ({
  token,
  schools,
  platformDomain,
}) => {
  const [selectedRole, setSelectedRole] = useState<AppRole>('parent');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    schools[0]?.id || 'SCH-001'
  );
  const [configs, setConfigs] = useState<PlayStoreAppConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [assetLinksStatus, setAssetLinksStatus] = useState<{
    checked: boolean;
    ok: boolean;
    count?: number;
    error?: string;
  } | null>(null);
  const [downloadingMode, setDownloadingMode] = useState<'single' | 'bundle' | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const appHost = typeof window !== 'undefined' ? window.location.host : 'localhost:3000';

  const activeSchool = useMemo(() => {
    return schools.find((s) => s.id === selectedSchoolId) || schools[0];
  }, [schools, selectedSchoolId]);

  const schoolName = activeSchool?.name || 'Dream Academy Hazirhat';
  const schoolSlug = (activeSchool?.subdomain || activeSchool?.code || activeSchool?.id || 'dreamacademy').toLowerCase();
  const cleanDomain = (platformDomain || appHost).replace(/^https?:\/\//, '');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
    showToast('Copied to clipboard');
  };

  useEffect(() => {
    if (schools.length > 0 && !schools.some((s) => s.id === selectedSchoolId)) {
      setSelectedSchoolId(schools[0].id);
    }
  }, [schools, selectedSchoolId]);

  const getConfigFor = (
    list: PlayStoreAppConfig[],
    school: TenantSchoolRecord | undefined,
    role: AppRole
  ): PlayStoreAppConfig => {
    const targetSid = school?.id || selectedSchoolId;
    const isPrimarySchool = schools[0]?.id === targetSid;
    const found = list.find(
      (c) =>
        c.targetRole === role &&
        (c.schoolId === targetSid || (!c.schoolId && isPrimarySchool))
    );
    if (found) {
      const def = buildDefaultConfig(school, role, origin);
      return {
        ...def,
        ...found,
        schoolId: targetSid,
        privacyPolicyUrl: found.privacyPolicyUrl || def.privacyPolicyUrl,
        shortDescription: found.shortDescription ?? def.shortDescription,
        fullDescription: found.fullDescription ?? def.fullDescription,
        publishStatus: found.publishStatus || 'Draft',
      };
    }
    return buildDefaultConfig(school, role, origin);
  };

  const loadConfigs = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ configs: PlayStoreAppConfig[] }>(
        '/api/super-admin/playstore-config',
        {},
        token
      );
      if (res?.configs && res.configs.length > 0) {
        setConfigs(res.configs);
      } else {
        const sch = schools[0];
        setConfigs([
          buildDefaultConfig(sch, 'parent', origin),
          buildDefaultConfig(sch, 'teacher', origin),
          buildDefaultConfig(sch, 'all', origin),
        ]);
      }
    } catch {
      const sch = schools[0];
      setConfigs([
        buildDefaultConfig(sch, 'parent', origin),
        buildDefaultConfig(sch, 'teacher', origin),
        buildDefaultConfig(sch, 'all', origin),
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfigs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const currentConfig = useMemo(
    () => getConfigFor(configs, activeSchool, selectedRole),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configs, activeSchool, selectedRole]
  );

  const parentConfig = useMemo(
    () => getConfigFor(configs, activeSchool, 'parent'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configs, activeSchool]
  );

  const teacherConfig = useMemo(
    () => getConfigFor(configs, activeSchool, 'teacher'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configs, activeSchool]
  );

  const updateConfigFor = (role: AppRole, patch: Partial<PlayStoreAppConfig>) => {
    const targetSid = activeSchool?.id || selectedSchoolId;
    const isPrimarySchool = schools[0]?.id === targetSid;
    setConfigs((prev) => {
      const idx = prev.findIndex(
        (c) =>
          c.targetRole === role &&
          (c.schoolId === targetSid || (!c.schoolId && isPrimarySchool))
      );
      const base = getConfigFor(prev, activeSchool, role);
      const updated: PlayStoreAppConfig = {
        ...base,
        ...patch,
        schoolId: targetSid,
        targetRole: role,
        id: `${targetSid}-${role}`,
        lastUpdated: new Date().toISOString(),
      };
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = updated;
        return next;
      }
      return [...prev, updated];
    });
  };

  const updateCurrentConfig = (patch: Partial<PlayStoreAppConfig>) => {
    updateConfigFor(selectedRole, patch);
  };

  const handleSaveConfigs = async () => {
    setSaving(true);
    try {
      // Ensure active school's parent, teacher, and unified configs are present in payload
      const merged = [...configs];
      for (const r of ['parent', 'teacher', 'all'] as AppRole[]) {
        const exists = merged.some(
          (c) => c.targetRole === r && c.schoolId === (activeSchool?.id || selectedSchoolId)
        );
        if (!exists) {
          merged.push(getConfigFor(merged, activeSchool, r));
        }
      }
      const res = await apiRequest<{ success: boolean; configs: PlayStoreAppConfig[]; assetLinksCount?: number }>(
        '/api/super-admin/playstore-config',
        {
          method: 'PUT',
          body: JSON.stringify({ configs: merged }),
        },
        token
      );
      if (res.configs) setConfigs(res.configs);
      showToast('Play Store apps saved & Digital Asset Links updated');
      await checkAssetLinks();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  const checkAssetLinks = async () => {
    try {
      const res = await fetch('/.well-known/assetlinks.json');
      if (res.ok) {
        const json = await res.json();
        setAssetLinksStatus({
          checked: true,
          ok: true,
          count: Array.isArray(json) ? json.length : 0,
        });
      } else {
        setAssetLinksStatus({
          checked: true,
          ok: false,
          error: `HTTP ${res.status}: ${res.statusText}`,
        });
      }
    } catch (err: unknown) {
      setAssetLinksStatus({
        checked: true,
        ok: false,
        error: err instanceof Error ? err.message : 'Network error',
      });
    }
  };

  const liveManifestUrl = `${origin}/api/apps/${encodeURIComponent(schoolSlug)}/${selectedRole}/manifest.webmanifest`;
  const livePrivacyUrl = `${origin}/api/public/privacy-policy?school=${encodeURIComponent(schoolSlug)}`;
  const directLaunchUrl = `${origin}${currentConfig.startUrl}`;
  const qrTargetUrl =
    currentConfig.publishStatus === 'Published' && currentConfig.playStoreUrl
      ? currentConfig.playStoreUrl
      : directLaunchUrl;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrTargetUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrTargetUrl]);

  // Populate a complete, Android Studio & Bubblewrap buildable TWA project into a JSZip folder
  const populateAndroidProject = async (
    folder: JSZip,
    cfg: PlayStoreAppConfig,
    icon192: Blob | null,
    icon512: Blob | null
  ) => {
    const roleManifestUrl = `${origin}/api/apps/${encodeURIComponent(schoolSlug)}/${cfg.targetRole}/manifest.webmanifest`;
    const rolePrivacyUrl = `${origin}/api/public/privacy-policy?school=${encodeURIComponent(schoolSlug)}`;
    const primaryFp = cfg.sha256Fingerprints[0] || '';
    const shortcuts =
      cfg.targetRole === 'parent'
        ? [
            { name: 'Attendance & Marks', short_name: 'Academics', url: cfg.startUrl, icon: 'icon' },
            { name: 'Pay School Fee', short_name: 'Pay Fee', url: cfg.startUrl, icon: 'icon' },
          ]
        : cfg.targetRole === 'teacher'
        ? [
            { name: 'Take Attendance', short_name: 'Attendance', url: cfg.startUrl, icon: 'icon' },
            { name: 'Submit Exam Marks', short_name: 'Marks', url: cfg.startUrl, icon: 'icon' },
          ]
        : [{ name: `${cfg.shortName} Home`, short_name: 'Home', url: cfg.startUrl, icon: 'icon' }];

    const twaManifest = {
      packageId: cfg.packageName,
      host: appHost,
      name: cfg.appName,
      launcherName: cfg.shortName,
      themeColor: cfg.themeColor,
      navigationColor: cfg.themeColor,
      navigationColorDark: cfg.themeColor,
      backgroundColor: cfg.backgroundColor,
      startUrl: cfg.startUrl,
      iconUrl: `${origin}/api/apps/${encodeURIComponent(schoolSlug)}/icon-512.png`,
      maskableIconUrl: `${origin}/api/apps/${encodeURIComponent(schoolSlug)}/icon-512.png`,
      appVersionName: cfg.versionName,
      appVersionCode: cfg.versionCode,
      enableNotifications: true,
      shortcuts,
      generatorApp: `${schoolName} Play Store Publisher`,
      webManifestUrl: roleManifestUrl,
      fallbackType: 'customtabs',
      features: {
        locationDelegation: { enabled: false },
        playBilling: { enabled: false },
      },
      alphaDependencies: { enabled: false },
      signingKey: {
        path: './android.keystore',
        alias: 'android',
      },
    };
    folder.file('twa-manifest.json', JSON.stringify(twaManifest, null, 2));

    folder.file(
      'build.gradle',
      `buildscript {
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
`
    );

    folder.file(
      'settings.gradle',
      `pluginManagement {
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
rootProject.name = "${cfg.shortName.replace(/[^a-zA-Z0-9]/g, '') || 'SchoolApp'}"
include ':app'
`
    );

    folder.file(
      'gradle.properties',
      `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
`
    );

    folder.file(
      'gradle/wrapper/gradle-wrapper.properties',
      `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.4-bin.zip
networkTimeout=10000
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`
    );

    folder.file(
      'app/proguard-rules.pro',
      `-keep class com.google.androidbrowserhelper.** { *; }
-keep class androidx.browser.** { *; }
-dontwarn com.google.androidbrowserhelper.**
`
    );

    const assetStatementsValue = JSON.stringify([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: cfg.packageName,
          sha256_cert_fingerprints: cfg.sha256Fingerprints,
        },
      },
    ]).replace(/"/g, '\\"');

    folder.file(
      'app/build.gradle',
      `plugins {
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
            defaultUrl: "${origin}${cfg.startUrl}",
            launcherName: "${cfg.shortName.replace(/"/g, '')}",
            assetStatements: '${assetStatementsValue}'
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
`
    );

    folder.file(
      'app/src/main/AndroidManifest.xml',
      `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${cfg.packageName}">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.LauncherActivity">

        <meta-data
            android:name="asset_statements"
            android:value="\${assetStatements}" />

        <activity
            android:name="com.google.androidbrowserhelper.trusted.LauncherActivity"
            android:label="@string/launcher_name"
            android:exported="true">

            <meta-data
                android:name="android.support.customtabs.trusted.DEFAULT_URL"
                android:value="\${defaultUrl}" />

            <meta-data
                android:name="android.support.customtabs.trusted.STATUS_BAR_COLOR"
                android:resource="@color/colorPrimary" />

            <meta-data
                android:name="android.support.customtabs.trusted.SPLASH_SCREEN_BACKGROUND_COLOR"
                android:resource="@color/colorBackground" />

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
`
    );

    folder.file(
      'app/src/main/res/values/strings.xml',
      `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapeXml(cfg.appName)}</string>
    <string name="launcher_name">${escapeXml(cfg.shortName)}</string>
</resources>
`
    );

    folder.file(
      'app/src/main/res/values/colors.xml',
      `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">${cfg.themeColor}</color>
    <color name="colorBackground">${cfg.backgroundColor}</color>
</resources>
`
    );

    folder.file(
      'app/src/main/res/values/styles.xml',
      `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.LauncherActivity" parent="android:Theme.Translucent.NoTitleBar">
        <item name="android:windowBackground">@color/colorBackground</item>
    </style>
</resources>
`
    );

    folder.file(
      'assetlinks.json',
      JSON.stringify(
        [
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: cfg.packageName,
              sha256_cert_fingerprints: primaryFp ? cfg.sha256Fingerprints : [],
            },
          },
        ],
        null,
        2
      )
    );

    if (icon192) {
      folder.file('app/src/main/res/mipmap-hdpi/ic_launcher.png', icon192);
      folder.file('app/src/main/res/mipmap-hdpi/ic_launcher_round.png', icon192);
    }
    if (icon512) {
      folder.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', icon512);
      folder.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png', icon512);
      folder.file('playstore-512x512-icon.png', icon512);
    }

    folder.file(
      'PLAY_STORE_LISTING.txt',
      `GOOGLE PLAY CONSOLE STORE LISTING KIT
====================================
School: ${schoolName} (${activeSchool?.code || schoolSlug})
Role Target: ${cfg.targetRole.toUpperCase()}
Package Name: ${cfg.packageName}
Version: ${cfg.versionName} (Code ${cfg.versionCode})

1. APP DETAILS
--------------
App Name (max 30 chars recommended): ${cfg.appName}
Short Description (max 80 chars): ${cfg.shortDescription || ''}
Category: Education
Free or Paid: Free

2. FULL DESCRIPTION
-------------------
${cfg.fullDescription || ''}

3. PRIVACY POLICY & APP ACCESS
------------------------------
Privacy Policy URL: ${cfg.privacyPolicyUrl || rolePrivacyUrl}
Live Manifest URL: ${roleManifestUrl}
App Start URL: ${origin}${cfg.startUrl}
Content Rating: Everyone / PEGI 3 (Educational Portal)
Target Audience: Parents, Guardians & School Faculty (Age 18+ account holders)
Ads Declaration: No, this app does not contain ads.

4. DATA SAFETY QUICK GUIDE
--------------------------
- Personal Info Collected: Name, Phone Number, Student ID/Class (Account management & School functionality)
- Financial Info: Handled securely by PCI-DSS gateways (Razorpay/PhonePe/Cashfree/Paytm); school does not store card/UPI PINs
- Data Encrypted in Transit: Yes (HTTPS TLS)
- Data Sold to Third Parties: No
`
    );

    folder.file(
      'PLAYSTORE_PUBLISH_GUIDE.md',
      `# ${cfg.appName} — Google Play Store Publishing Guide

- **School:** ${schoolName}
- **Target Portal:** ${cfg.targetRole.toUpperCase()}
- **Package ID:** \`${cfg.packageName}\`
- **Manifest URL:** \`${roleManifestUrl}\`
- **Launch URL:** \`${origin}${cfg.startUrl}\`
- **Privacy Policy URL:** \`${cfg.privacyPolicyUrl || rolePrivacyUrl}\`

## Option 1: Fast CLI Build via Google Bubblewrap (Recommended)
\`\`\`bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest="${roleManifestUrl}"
bubblewrap build
\`\`\`
Upload the generated \`app-release-bundle.aab\` to Google Play Console -> Production.

## Option 2: Build in Android Studio
1. Open this extracted project folder in **Android Studio**.
2. Wait for Gradle Sync to finish.
3. Click **Build > Generate Signed Bundle / APK... > Android App Bundle (.aab)**.
4. Upload the signed \`.aab\` to Google Play Console.
5. Copy the **SHA-256 fingerprint** from Play Console > Setup > App Integrity into the Super Admin Play Store Publisher panel and click **Save Settings** so \`/.well-known/assetlinks.json\` verifies cleanly and removes the Chrome address bar.
`
    );
  };

  const fetchIcons = async (): Promise<{ icon192: Blob | null; icon512: Blob | null }> => {
    let icon192: Blob | null = null;
    let icon512: Blob | null = null;
    try {
      const [res192, res512] = await Promise.all([
        fetch(`/api/apps/${encodeURIComponent(schoolSlug)}/icon-192.png`),
        fetch(`/api/apps/${encodeURIComponent(schoolSlug)}/icon-512.png`),
      ]);
      if (res192.ok) icon192 = await res192.blob();
      if (res512.ok) icon512 = await res512.blob();
    } catch {
      // ignore if icons unavailable
    }
    return { icon192, icon512 };
  };

  const triggerZipDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadSingleProject = async () => {
    setDownloadingMode('single');
    try {
      const zip = new JSZip();
      const { icon192, icon512 } = await fetchIcons();
      await populateAndroidProject(zip, currentConfig, icon192, icon512);
      const content = await zip.generateAsync({ type: 'blob' });
      triggerZipDownload(content, `${currentConfig.packageName}_PlayStore_Project.zip`);
      showToast(`Downloaded ${currentConfig.appName} Play Store project`);
    } catch {
      showToast('Failed to package Android Studio ZIP');
    } finally {
      setDownloadingMode(null);
    }
  };

  const handleDownloadDualBundle = async () => {
    setDownloadingMode('bundle');
    try {
      const zip = new JSZip();
      const { icon192, icon512 } = await fetchIcons();
      const parentFolder = zip.folder(`${parentConfig.packageName}-parent-app`)!;
      const teacherFolder = zip.folder(`${teacherConfig.packageName}-teacher-app`)!;
      await populateAndroidProject(parentFolder, parentConfig, icon192, icon512);
      await populateAndroidProject(teacherFolder, teacherConfig, icon192, icon512);
      zip.file(
        'README.txt',
        `${schoolName} — Dual Play Store App Bundle\n\nFolders included:\n1. ${parentConfig.packageName}-parent-app/ (${parentConfig.appName})\n2. ${teacherConfig.packageName}-teacher-app/ (${teacherConfig.appName})\n\nEach folder is an independent Android Studio / Bubblewrap TWA project ready to build into a signed .aab for Google Play Console.`
      );
      const content = await zip.generateAsync({ type: 'blob' });
      triggerZipDownload(content, `${schoolSlug}_Parent_and_Teacher_PlayStore_Apps.zip`);
      showToast(`Downloaded Parent + Teacher Play Store Bundle for ${schoolName}`);
    } catch {
      showToast('Failed to generate dual app bundle');
    } finally {
      setDownloadingMode(null);
    }
  };

  const bubblewrapCommand = `npx @bubblewrap/cli init --manifest="${liveManifestUrl}"\nnpx @bubblewrap/cli build`;

  const statusToneClass = (status?: PublishStatus) => {
    if (status === 'Published') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    if (status === 'In Review') return 'text-amber-700 bg-amber-50 border-amber-200';
    if (status === 'Testing') return 'text-blue-700 bg-blue-50 border-blue-200';
    return 'text-slate-600 bg-slate-100 border-slate-200';
  };

  return (
    <div className="space-y-5">
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-slate-900 text-white rounded-xl p-5 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Super Admin Play Store App Generator ({cleanDomain})</span>
          </div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
            Generate &amp; Publish Teacher &amp; Parent Apps to Google Play
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Configure school-specific Parent &amp; Teacher Android apps, verify Digital Asset Links, export complete Android Studio (.aab) projects, and sync live Play Store download links to each school portal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSaveConfigs}
            disabled={saving || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save & Sync Links'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSingleProject}
            disabled={downloadingMode !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadingMode === 'single' ? 'Building ZIP...' : `Download ${ROLE_META[selectedRole].label} (.ZIP)`}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadDualBundle}
            disabled={downloadingMode !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            <span>
              {downloadingMode === 'bundle' ? 'Packaging Both...' : 'Generate Both (Parent + Teacher ZIP)'}
            </span>
          </button>
        </div>
      </div>

      {/* School Selector + Dual App Switcher Overview */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Select School Tenant &amp; App Role</h2>
            <p className="text-xs text-slate-500">
              Each school tenant maintains independent Parent, Teacher, and Unified Play Store packages.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">School:</label>
            <select
              value={selectedSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-blue-600 min-w-[220px]"
            >
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.subdomain || s.code || s.id})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Side-by-side App Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(['parent', 'teacher', 'all'] as AppRole[]).map((role) => {
            const cfg = getConfigFor(configs, activeSchool, role);
            const active = selectedRole === role;
            const Icon = role === 'parent' ? Users : role === 'teacher' ? UserCheck : Globe;
            return (
              <button
                key={role}
                type="button"
                onClick={() => setSelectedRole(role)}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: cfg.themeColor }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {ROLE_META[role].label}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {cfg.packageName}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${statusToneClass(
                      cfg.publishStatus
                    )}`}
                  >
                    {cfg.publishStatus || 'Draft'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-2 line-clamp-2">
                  {ROLE_META[role].highlights}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Editor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Package, Release Status, Store Copy, Digital Asset Links */}
        <div className="lg:col-span-7 space-y-5">
          {/* App Identity & Build Config */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  {ROLE_META[selectedRole].label} Package &amp; Play Store Listing
                </h3>
                <p className="text-xs text-slate-500">{ROLE_META[selectedRole].subtitle}</p>
              </div>
              <span className="text-[11px] font-mono font-semibold bg-slate-100 text-slate-800 px-2.5 py-1 rounded border border-slate-200">
                {currentConfig.packageName}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Play Store App Title</label>
                <input
                  type="text"
                  maxLength={50}
                  value={currentConfig.appName}
                  onChange={(e) => updateCurrentConfig({ appName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Launcher Icon Name (max 15)</label>
                <input
                  type="text"
                  maxLength={15}
                  value={currentConfig.shortName}
                  onChange={(e) => updateCurrentConfig({ shortName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-medium"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="font-semibold text-slate-700">
                  Android Application ID (Unique Package Name)
                </label>
                <input
                  type="text"
                  value={currentConfig.packageName}
                  onChange={(e) =>
                    updateCurrentConfig({
                      packageName: e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''),
                    })
                  }
                  placeholder="com.schoolslug.parent"
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-blue-600"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="font-semibold text-slate-700">
                  Deep-Link Start Path (Opens Directly to {selectedRole === 'all' ? 'School' : selectedRole.toUpperCase()} Portal)
                </label>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-2 bg-slate-100 border border-slate-300 rounded-lg text-slate-500 font-mono text-[11px] shrink-0 hidden sm:inline">
                    {origin}
                  </span>
                  <input
                    type="text"
                    value={currentConfig.startUrl}
                    onChange={(e) => updateCurrentConfig({ startUrl: e.target.value })}
                    className="flex-1 px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-blue-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Version Name</label>
                <input
                  type="text"
                  value={currentConfig.versionName}
                  onChange={(e) => updateCurrentConfig({ versionName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Version Code</label>
                <input
                  type="number"
                  min={1}
                  value={currentConfig.versionCode}
                  onChange={(e) =>
                    updateCurrentConfig({ versionCode: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Play Store Release Status</label>
                <select
                  value={currentConfig.publishStatus || 'Draft'}
                  onChange={(e) =>
                    updateCurrentConfig({ publishStatus: e.target.value as PublishStatus })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-blue-600 font-semibold"
                >
                  <option value="Draft">Draft (Preparing Build)</option>
                  <option value="Testing">Internal / Closed Testing</option>
                  <option value="In Review">In Google Play Review</option>
                  <option value="Published">Published on Google Play Store</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Theme &amp; Splash Colors</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    title="Theme color"
                    value={currentConfig.themeColor}
                    onChange={(e) => updateCurrentConfig({ themeColor: e.target.value })}
                    className="w-9 h-9 p-0.5 border border-slate-300 rounded-lg cursor-pointer"
                  />
                  <input
                    type="text"
                    value={currentConfig.themeColor}
                    onChange={(e) => updateCurrentConfig({ themeColor: e.target.value })}
                    className="w-24 px-2.5 py-2 font-mono border border-slate-300 rounded-lg text-xs"
                  />
                  <input
                    type="color"
                    title="Splash background color"
                    value={currentConfig.backgroundColor}
                    onChange={(e) => updateCurrentConfig({ backgroundColor: e.target.value })}
                    className="w-9 h-9 p-0.5 border border-slate-300 rounded-lg cursor-pointer"
                  />
                </div>
              </div>

              {/* Live Google Play Listing URL */}
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">
                    Live Google Play Store URL (Visible to School Admin &amp; Parents)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentConfig({
                        playStoreUrl: `https://play.google.com/store/apps/details?id=${currentConfig.packageName}`,
                      })
                    }
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Fill Play Store URL from Package ID
                  </button>
                </div>
                <input
                  type="url"
                  value={currentConfig.playStoreUrl || ''}
                  onChange={(e) => updateCurrentConfig({ playStoreUrl: e.target.value })}
                  placeholder={`https://play.google.com/store/apps/details?id=${currentConfig.packageName}`}
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-blue-600"
                />
              </div>

              {/* Privacy Policy URL */}
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">
                    Privacy Policy URL (Required by Play Console)
                  </label>
                  <a
                    href={livePrivacyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    <span>Preview Policy Page</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={currentConfig.privacyPolicyUrl || livePrivacyUrl}
                    onChange={(e) => updateCurrentConfig({ privacyPolicyUrl: e.target.value })}
                    className="flex-1 px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(currentConfig.privacyPolicyUrl || livePrivacyUrl, 'privacy')
                    }
                    className="px-3 py-2 border border-slate-300 rounded-lg hover:bg-slate-50 font-semibold text-slate-700 whitespace-nowrap"
                  >
                    {copiedKey === 'privacy' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* Short Description */}
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">
                    Play Store Short Description
                  </label>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {(currentConfig.shortDescription || '').length}/80
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={currentConfig.shortDescription || ''}
                  onChange={(e) => updateCurrentConfig({ shortDescription: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600"
                />
              </div>

              {/* Full Description */}
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">
                    Play Store Full Description (Exported in PLAY_STORE_LISTING.txt)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(currentConfig.fullDescription || '', 'full-desc')
                    }
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    {copiedKey === 'full-desc' ? 'Copied Description' : 'Copy Description'}
                  </button>
                </div>
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={currentConfig.fullDescription || ''}
                  onChange={(e) => updateCurrentConfig({ fullDescription: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 leading-relaxed"
                />
              </div>
            </div>
          </div>

          {/* Digital Asset Links */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-amber-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  Play Console SHA-256 Fingerprints &amp; Digital Asset Links
                </h3>
              </div>
              <button
                type="button"
                onClick={checkAssetLinks}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Verify /.well-known/assetlinks.json</span>
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Paste the SHA-256 certificate fingerprint from <strong>Google Play Console &rarr; App Integrity</strong>. Saving updates <code className="text-blue-700 font-mono">/.well-known/assetlinks.json</code> live so Android opens your app full-screen without the Chrome address bar.
            </p>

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
                      ? 'Digital Asset Links Active (HTTP 200 OK)'
                      : 'Asset Links Check Failed'}
                  </span>
                  <div className="text-[11px] mt-0.5 font-mono">
                    {assetLinksStatus.ok
                      ? `${origin}/.well-known/assetlinks.json — ${assetLinksStatus.count || 0} verified Android package(s)`
                      : assetLinksStatus.error}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700">
                App Signing SHA-256 Fingerprints:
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
                    placeholder="14:6D:E9:44:C4:B9:71:98:..."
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
                    className="p-2 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                    title="Remove fingerprint"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  updateCurrentConfig({
                    sha256Fingerprints: [...(currentConfig.sha256Fingerprints || []), ''],
                  })
                }
                className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 pt-1 cursor-pointer"
              >
                + Add Play Signing SHA-256 Fingerprint
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Store Preview, QR Code, Manifest Endpoint, Publish Checklist */}
        <div className="lg:col-span-5 space-y-5">
          {/* Play Store Card & QR Preview */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="border-b border-slate-200 pb-2.5 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Store Listing &amp; Install QR</h3>
              <span
                className={`text-[11px] px-2 py-0.5 rounded font-semibold border ${statusToneClass(
                  currentConfig.publishStatus
                )}`}
              >
                {currentConfig.publishStatus || 'Draft'}
              </span>
            </div>

            <div className="flex items-center gap-3.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <img
                src={`/api/apps/${encodeURIComponent(schoolSlug)}/icon-512.png`}
                alt="App Icon"
                className="w-16 h-16 rounded-2xl border border-slate-300 object-contain p-0.5 bg-white shrink-0"
              />
              <div className="min-w-0 flex-1">
                <h4 className="font-bold text-sm text-slate-900 truncate">
                  {currentConfig.appName}
                </h4>
                <div className="text-xs text-emerald-700 font-semibold truncate">{schoolName}</div>
                <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                  {currentConfig.packageName}
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  Education · Rated 3+ · v{currentConfig.versionName}
                </div>
              </div>
            </div>

            {/* QR Code + Live Links */}
            <div className="flex items-center gap-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="w-24 h-24 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="App Install QR" className="w-22 h-22 object-contain" />
                ) : (
                  <QrCode className="w-8 h-8 text-slate-400" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2 text-xs">
                <div className="font-bold text-slate-900">
                  {currentConfig.publishStatus === 'Published' && currentConfig.playStoreUrl
                    ? 'Google Play Store QR Code'
                    : 'Direct Portal App Launch QR'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 break-all line-clamp-2">
                  {qrTargetUrl}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(qrTargetUrl, 'qr-target')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-[11px] cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedKey === 'qr-target' ? 'Copied' : 'Copy App URL'}</span>
                  </button>
                  <a
                    href={liveManifestUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-blue-700 font-semibold text-[11px]"
                  >
                    <FileText className="w-3 h-3" />
                    <span>Manifest JSON</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Download & Bubblewrap Actions */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleDownloadSingleProject}
                disabled={downloadingMode !== null}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download {ROLE_META[selectedRole].label} Android Studio (.ZIP)</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadDualBundle}
                disabled={downloadingMode !== null}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Download Parent + Teacher Dual App Bundle (.ZIP)</span>
              </button>

              <button
                type="button"
                onClick={() => copyToClipboard(bubblewrapCommand, 'bubblewrap-cmd')}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'bubblewrap-cmd' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy Bubblewrap CLI Command (Uses Role Manifest)</span>
              </button>
            </div>
          </div>

          {/* Play Store Release Checklist */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-bold text-sm text-slate-900 border-b border-slate-200 pb-2 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-700" />
              <span>Play Store Publishing Steps (Parent &amp; Teacher)</span>
            </h3>

            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded bg-blue-100 text-blue-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5 tabular-nums">
                  1
                </span>
                <div>
                  <strong className="text-slate-800">Download Dual Bundle or Single ZIP:</strong>
                  <p className="text-[11px] text-slate-500">
                    Each ZIP includes Gradle build scripts, ProGuard rules, launcher icons, <code className="font-mono">twa-manifest.json</code>, and <code className="font-mono">PLAY_STORE_LISTING.txt</code>.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded bg-blue-100 text-blue-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5 tabular-nums">
                  2
                </span>
                <div>
                  <strong className="text-slate-800">Build Signed App Bundle (.aab):</strong>
                  <p className="text-[11px] text-slate-500">
                    Open in Android Studio (Build &rarr; Generate Signed Bundle) or run <code className="bg-slate-100 px-1 font-mono">bubblewrap build</code>.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded bg-blue-100 text-blue-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5 tabular-nums">
                  3
                </span>
                <div>
                  <strong className="text-slate-800">Upload to Play Console &amp; Copy SHA-256:</strong>
                  <p className="text-[11px] text-slate-500">
                    Paste your Privacy Policy URL, store copy, and App Integrity SHA-256 key here, then set status to <strong>Published</strong> and add the Play Store link so School Admins can share it immediately.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </span>
                <div>
                  <strong className="text-slate-800">Auto-Synced to School Portal:</strong>
                  <p className="text-[11px] text-slate-500">
                    Once saved, {schoolName} admins immediately see the Play Store link and QR codes inside their App Release tab.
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
