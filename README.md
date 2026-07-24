# Print Studio FC v7

## Perubahan utama

### 1. Orientasi pasfoto dikunci
Pengaturan zoom, rotasi, geser, brightness, dan kontras tetap melekat pada komposisi foto.
Saat Potret diubah menjadi Lanskap, aplikasi memutar seluruh pasfoto sebagai satu kesatuan
seperti foto yang ditidurkan. Fokus dan posisi objek tidak dihitung ulang.

### 2. Penghapus background lokal tanpa library
Seluruh pemrosesan menggunakan JavaScript dan Canvas 2D API di browser:

- flood-fill/region-growing dimulai hanya dari piksel tepi gambar;
- pencocokan warna memakai ruang HSV agar lebih toleran terhadap perubahan pencahayaan;
- beberapa warna dominan pada tepi dipakai sebagai palet background;
- opening (erode → dilate) mengurangi bintik salah deteksi;
- closing (dilate → erode) menutup lubang kecil;
- mask diberi feathering halus sekitar 2–4 piksel pada hasil akhir;
- mode transparan menghasilkan PNG;
- mode warna mengganti background dengan alpha blending halus;
- foto kamera besar diperkecil untuk deteksi mask, lalu mask diperbesar kembali;
- tidak ada API, server, library eksternal, atau build step.

## Trade-off HSV

HSV lebih toleran terhadap perubahan terang-gelap daripada jarak RGB sederhana, tetapi
perhitungannya lebih berat. Untuk menjaga kecepatan pada HP, analisis mask dibatasi sekitar
720 px pada sisi terpanjang di perangkat mobile dan sekitar 900 px di desktop. Foto kerja
tetap dipertahankan pada resolusi yang memadai untuk pasfoto, lalu mask di-upscale dengan
interpolasi halus.

## Cara memperbarui GitHub

Timpa berkas berikut di root repository:

- index.html
- styles.css
- app.js
- README.md
- .nojekyll

Commit yang disarankan:

Update Print Studio FC v7
