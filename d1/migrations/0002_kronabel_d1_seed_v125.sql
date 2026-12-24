-- =============================================================================
-- KRONABEL WEBSITE CMS - SEED AWAL D1 (SINKRON RILIS RESMI v1.2.5)
-- File: d1/migrations/0002_kronabel_d1_seed_v125.sql
-- Catatan: Idempotent (INSERT OR IGNORE), distribusi resmi Installer (.exe) saja.
-- =============================================================================

INSERT OR IGNORE INTO site_settings (key, value, is_public, description)
VALUES
(
    'general',
    '{"brandName":"KRONABEL","brandSubtitle":"Aplikasi Bel Sekolah Otomatis","tagline":"Bel Otomatis, Waktu Lebih Teratur.","siteUrl":"https://kronabel.vercel.app","targetOS":"Windows 10 & Windows 11 (64-bit)","author":"Pengembang Kronabel"}',
    1,
    'Pengaturan umum identitas website'
),
(
    'donation',
    '{"platform":"Saweria","url":"https://saweria.co/sartikamuhammadeko","status":"active","label":"Dukung Pengembang","description":"KRONABEL 100% gratis digunakan untuk seluruh sekolah di Indonesia tanpa biaya lisensi maupun langganan. Jika Anda merasa aplikasi ini bermanfaat, Anda dapat memberikan dukungan untuk keberlanjutan pengembangan."}',
    1,
    'Konfigurasi donasi sukarela Saweria'
),
(
    'release',
    '{"latestVersion":"1.2.5","releaseDate":"23 Desember 2026","framework":"Python 3.11.9 + PySide6 (Qt 6.12 Native)","architecture":"Windows x64 (64-bit)","githubReleaseUrl":"https://github.com/EkoSartika/kronabel/releases/tag/v1.2.5","repositoryUrl":"https://github.com/EkoSartika/kronabel","installer":{"filename":"KRONABEL_Setup_v1.2.5.exe","size":"45.67 MB","sha256":"115776e7f45b9fb9dff54117bd5db622e07590cefdd4c15aa806ece8f4c58122","downloadUrl":"https://github.com/EkoSartika/kronabel/releases/download/v1.2.5/KRONABEL_Setup_v1.2.5.exe"}}',
    1,
    'Konfigurasi rilis dan link download aplikasi (Installer-only mulai v1.2.5)'
);

INSERT OR IGNORE INTO site_content (key, page, section, title, content, status)
VALUES
(
    'home.hero',
    'beranda',
    'hero',
    'Hero Section Beranda',
    '{"heading":"KRONABEL","tagline":"“Bel Otomatis, Waktu Lebih Teratur.”","description":"Kelola jadwal bel sekolah secara praktis melalui aplikasi Windows yang mudah digunakan. Gratis, tanpa biaya langganan, dan bekerja 100% offline.","ctaDownloadText":"Unduh Gratis (v1.2.5)","ctaDownloadHref":"/unduh","ctaSupportText":"Dukung Pengembang","ctaSupportHref":"/dukungan","previewImage":"/images/screenshot_real_compact.png"}',
    'published'
),
(
    'home.cta_bottom',
    'beranda',
    'cta_bottom',
    'CTA Bawah Beranda',
    '{"title":"Mulai Gunakan KRONABEL Hari Ini","description":"Tingkatkan ketepatan jam pelajaran di sekolah Anda dengan aplikasi bel otomatis yang handal, elegan, dan mudah dikelola.","primaryButtonText":"Buka Halaman Unduh","primaryButtonHref":"/unduh","secondaryButtonText":"Pelajari Panduan","secondaryButtonHref":"/panduan"}',
    'published'
),
(
    'about.intro',
    'tentang',
    'intro',
    'Pengenalan KRONABEL',
    '{"title":"Mengenal KRONABEL","subtitle":"Inisiatif perangkat lunak bel sekolah otomatis yang handal, elegan, dan didedikasikan sepenuhnya untuk pendidikan di Indonesia.","purposeTitle":"Latar Belakang & Tujuan","purposeSubtitle":"Menghadirkan ketertiban waktu belajar tanpa biaya tinggi","paragraph1":"Ketepatan pergantian jam pelajaran merupakan salah satu fondasi disiplin di lingkungan sekolah. Namun, banyak sekolah masih bergantung pada pemukulan bel manual oleh petugas piket yang rentan terlambat, atau terbebani oleh perangkat bel digital impor berbiaya jutaan rupiah yang sulit diatur jadwalnya.","paragraph2":"KRONABEL hadir sebagai solusi perangkat lunak Windows yang dapat dipasang langsung pada komputer ruang guru atau ruang piket. Dengan menghubungkan output audio komputer ke amplifier pengeras suara sekolah, seluruh jadwal bel berbunyi secara presisi, teratur, dan otomatis setiap hari."}',
    'published'
),
(
    'support.intro',
    'dukungan',
    'intro',
    'Halaman Dukungan Pengembang',
    '{"badge":"Dukungan Pengembang","title":"Dukung Pengembangan KRONABEL","subtitle":"KRONABEL didedikasikan 100% gratis untuk seluruh satuan pendidikan di Indonesia tanpa batasan waktu dan tanpa biaya tersembunyi.","cardTitle":"Traktir Kopi untuk Pengembang","cardDescription":"Jika KRONABEL terbukti membantu ketertiban waktu belajar di sekolah Anda, meringankan tugas bapak/ibu guru piket, dan menghemat anggaran sekolah, Anda dapat menyisihkan donasi sukarela melalui platform Saweria.","buttonText":"Dukung KRONABEL","disclaimer":"Dukungan ini bersifat sukarela untuk mendukung keberlanjutan pengembangan. Aplikasi KRONABEL tetap 100% gratis digunakan untuk seluruh sekolah di Indonesia."}',
    'published'
);
