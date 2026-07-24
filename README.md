# Print Studio FC v3 — GitHub Pages

Versi ini memperbarui modul pasfoto dan sistem tanda potong. Seluruh pengolahan gambar tetap berjalan secara lokal di browser.

## Perubahan v3

- Kontrol zoom, rotasi, serta geser X/Y digabung dalam satu tombol **Atur Zoom, Rotasi & Geser**.
- Semua kontrol penyuntingan posisi memakai input angka.
- Setiap foto memiliki tombol **Ubah ke Lanskap/Potret**.
- Setiap foto memiliki tombol **Salin** agar gambar yang sama dapat dibuat dalam beberapa ukuran tanpa unggah ulang.
- Tanda potong tidak lagi menempel di setiap sudut gambar.
- Garis potong dibuat sebagai satu garis pendek pada tepi susunan, seperti contoh mesin layout foto.
- Titik potong juga mengikuti batas sel pemotongan.
- Posisi batas potong berada di tengah jarak kosong antargambar.
- Sistem tanda potong baru digunakan pada modul pasfoto dan KTP.

## Memperbarui GitHub Pages

Unggah dan timpa file berikut pada root repository:

- `index.html`
- `styles.css`
- `app.js`
- `README.md`
- `.nojekyll`

Commit yang disarankan: `Update Print Studio FC v3`.

Setelah GitHub Pages selesai membangun situs, buka ulang menggunakan Ctrl+F5 atau tab samaran agar cache versi lama tidak digunakan.

## Catatan tanda potong

Jarak antarfoto dibagi dua. Garis pemotongan berada tepat pada titik tengah jarak tersebut. Dengan demikian, ruang kosong di kiri dan kanan hasil potongan menjadi seimbang.
