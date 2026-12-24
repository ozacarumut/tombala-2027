# Tombalayı internette yayınla (bir kez, yaklaşık 15 dakika)

Sonunda tombala senin bir internet adresin olur, örneğin `https://tombala-2027.onrender.com`.

- Büyük ekranı TV'nin, laptopun ya da tabletin tarayıcısında açarsın: `adres/tv`
- Oyuncular TV'deki QR kodu telefonla okutup girer. Hesap, uygulama ya da aynı Wi-Fi gerekmez.
- Oyunu sen `adres/host` sayfasından yönetirsin.

Bunun için iki ücretsiz hesap gerekir: **GitHub** (dosyaları koymak için) ve **Render** (siteyi çalıştırmak için). Kredi kartı istenmez.

## 1. Dosyaları GitHub'a koy

1. `Tombala-2027.zip` dosyasına çift tıkla. Yanında bir klasör açılır, içinde `server.js`, `public`, `render.yaml` gibi dosyalar vardır.
2. github.com'a git, hesabın yoksa **Sign up** ile aç.
3. Sağ üstteki **+** işaretine, sonra **New repository**'ye bas.
4. **Repository name** kısmına `tombala-2027` yaz. **Public** seçili kalsın. Başka bir şeye dokunmadan en alttaki yeşil **Create repository**'ye bas.
5. Açılan sayfada **uploading an existing file** bağlantısına tıkla.
6. Klasörün **içindekileri** (klasörün kendisini değil) seçip sayfaya sürükle. `server.js`, `game.js`, `package.json`, `render.yaml`, `README.md`, `INTERNETTE-YAYINLA.md`, `public` ve `test` klasörleri olmalı. Yükleme bitince en alttaki yeşil **Commit changes**'a bas.

Kontrol: repo sayfasında `server.js` dosyasını doğrudan görmelisin. Bir `tombala` klasörüne girmen gerekiyorsa dosyaları bir kat fazla içeri koymuşsun demektir, repoyu silip 4. adımdan tekrar yap.

## 2. Render'da yayınla

1. render.com'a git, **Get Started** de ve **GitHub ile** kaydol. Böylece Render GitHub'ı görebilir.
2. Panelde sağ üstteki **New +** menüsünden **Blueprint**'i seç.
3. GitHub'dan `tombala-2027` deposunu seç. (Depo görünmezse "Configure account" ile Render'a bu depoya izin ver.)
4. Render `render.yaml` dosyasını okur ve senden **PIN** ister. Host panelinin şifresi bu. **6 haneli bir sayı** yaz, ör. `482915`. Bunu sakla, sonra lazım olacak. Ardından **Deploy Blueprint**'e bas.
5. 2-4 dakika içinde servisin yanında **Live** yazar. Servisin adına tıklayınca üstte adresi görürsün (`https://tombala-2027....onrender.com`).

## 3. Dene

1. Adresin sonuna `/host` ekleyip aç. PIN'i yaz. Kart ücretini seç.
2. Başka bir cihazda (ya da telefonunda) `/tv` adresini aç. Sağ üstte QR kodu görürsün.
3. Telefonla QR'ı okut, bir isimle gir, kart seç. Host panelinden **Oyunu başlat**'a bas, **SAYI ÇEK**'e bas.
4. TV'de veya laptopta **Sesi aç**'a basıp sayının sesli okunduğunu duy.

TV'de uzun adres yazmak zorsa: adresi telefonundan kendine mesajla gönder ve TV tarayıcısında aç ya da kısa yolu kullan: `adres/t`.

## Oyun gecesi için bilmen gerekenler

- **İlk açılış yavaştır.** Ücretsiz Render 15 dakika kimse kullanmazsa sunucuyu uyutur, yeniden açılması yaklaşık 1 dakika sürer ve "bekleniyor" sayfası gösterir. Misafirler gelmeden 10 dakika önce `/host` sayfasını aç. Oyun başlayınca sunucu kendini uyanık tutar.
- **Oyun sırasında host panelini (`/host`) aynı cihazda açık tut.** Render ücretsiz serviste dosya saklayamaz. Sunucu beklenmedik şekilde yeniden başlarsa oyun sıfırlanır, ama host paneli oyunun yedeğini tarayıcıda tutar. Yeniden başlama olunca panelde **Oyun kaydı bulundu** kutusu çıkar, **Geri yükle**'ye basınca oyuncular, kartlar ve çıkan sayılar geri gelir. Bu yedek sadece o tarayıcıda saklanır, gizli sekme açma.
- **Sesi tek cihazda aç**, yoksa yankı olur. Cihazda Türkçe ses yüklü olmalı.
- **Oyundan bir gün önce bir deneme oyunu oyna.** Sonra host panelinde **Her şeyi sıfırla**'ya bas.
- **PIN'i kimseye verme.** PIN'i yanlış girme sınırı var: aynı yerden 10 yanlış denemeden sonra birkaç dakika beklemek gerekir.

## Siteyi güncellemek istersen

Yeni sürümün dosyalarını GitHub'daki depona yükleyince Render kendiliğinden yeniden yayınlar:

1. Yeni zip'i aç. GitHub'da `tombala-2027` deposunu aç, **Add file > Upload files**'a bas.
2. Klasörün **içindeki her şeyi** (Cmd+A ile seç) pencereye sürükle. Aynı adlı dosyalar yenisiyle değişir. Klasörün kendisini değil içindekileri yükle.
3. Aşağıda **Commit changes**'e bas.
4. Render 2-4 dakika içinde yeniden yayınlar. Kendiliğinden başlamazsa Render'da servise gir, **Manual Deploy > Deploy latest commit**'e bas. **Live** yazınca hazır.

Not: Yeniden yayınlama sunucuyu yeniden başlatır, o sırada devam eden oyun silinir. `PIN` ayarın korunur. Güncellemeyi oyundan önce yap.

## Olmazsa

- **Render'da "Deploy failed" yazıyor:** Servise tıkla, **Logs**'a bak. Son satırların ekran görüntüsünü bana at.
- **Adres açılıyor ama sayfa bomboş:** Bir dakika bekle ve yenile (sunucu uyanıyor olabilir).
- **PIN'i unuttum:** Render'da servise, **Environment**'a gir, `PIN` değerini görür ya da değiştirirsin.

## Alternatif: hesap açmadan, Mac'ten (denenmedi)

Sunucu Mac'inde çalışırken Cloudflare'in ücretsiz tüneliyle internete açabilirsin. Mac'in açık, uyanık ve internete bağlı kalması gerekir. Bu yolu burada deneyemedim, o yüzden Render'ı öneririm.

1. README'deki gibi Terminal'de `caffeinate -i node server.js` ile sunucuyu başlat.
2. Başka bir Terminal penceresinde (Homebrew kuruluysa): `brew install cloudflared`, sonra `cloudflared tunnel --url http://localhost:3000`
3. Çıkan `https://....trycloudflare.com` adresini oyuncular ve büyük ekran için kullan. `/host` sayfasını Mac'te `http://localhost:3000/host` olarak aç, PIN orada kendiliğinden girilir.
