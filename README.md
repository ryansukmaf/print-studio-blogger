# Print Studio FC v5

Versi ini memperbaiki perilaku orientasi dan jarak pada modul Cetak Pasfoto.

## Perubahan v5

### 1. Portrait dan landscape benar-benar berbeda
- Mode **Potret** menggunakan ukuran dasar, misalnya 30 × 40 mm.
- Mode **Lanskap** menukar ukuran menjadi 40 × 30 mm.
- Isi gambar ikut diputar 90° dan disesuaikan ke bingkai landscape, bukan hanya mengubah bentuk canvas.
- Zoom, rotasi tambahan, dan pergeseran tetap dapat digunakan setelah orientasi diubah.

### 2. Jarak hanya untuk ukuran foto yang berbeda
- Kolom **Jarak antarukuran** hanya memberi ruang ketika ukuran atau orientasi foto berubah.
- Foto dengan ukuran sama disusun rapat, edge-to-edge, tanpa jarak.
- Bila foto dengan ukuran berbeda masih muat dalam baris yang sama, jarak hanya muncul pada batas pergantian ukuran.
- Jika ukuran yang sama berlanjut ke baris berikutnya, antarbaris tetap rapat.
- Frame tetap menjadi bagian dari setiap foto dan tidak menggunakan nilai jarak layout.

### 3. Tanda potong mengikuti susunan baru
- Pada foto yang rapat, tanda potong berada di batas bersama antar foto.
- Pada ruang antarukuran, tanda potong berada di titik tengah ruang tersebut.

## Berkas yang perlu diunggah ke GitHub
- `index.html`
- `styles.css`
- `app.js`
- `.nojekyll`

Timpa berkas lama di root repository, lalu commit perubahan.
