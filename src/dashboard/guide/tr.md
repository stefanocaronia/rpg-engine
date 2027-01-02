<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: eksiksiz kılavuz

**RPG Engine**, masa başı rol yapma oyununu **yapay zekâ oyun yöneticisiyle** oynamanı sağlar. Oyunu **gösterge panelinde** oynarsın: bilgisayarındaki bu pencerede karakter kağıdın, zarlar, haritalar, günlüğün ve oyun yöneticisiyle **sohbetin** bulunur.

Bu kılavuz nasıl oynayacağını anlatır. Sayfa kendi düğmelerini kendisi açıklar: imleci birinin üstünde beklet, ne yaptığını görürsün.

## Hızlı başlangıç <!-- icon: send -->

1. [nodejs.org](https://nodejs.org) adresinden **Node.js** kur (LTS sürümü).
2. Yeni bir terminal aç ve `npm install -g rpg-engine` yaz. Windows betiklerin çalıştırılmasının devre dışı olduğunu söylerse `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` yaz, evet de ve yeniden dene.
3. `rpg open` yaz: RPG Engine'in simgesi masaüstüne eklenir ([2.2](#22-installing)). Bundan sonra RPG Engine'i simgesinden başlatırsın.
4. **Yeni kampanya**'ya bas, **Yeni bir hikâye**'yi seç, bir ad ver ve **Oluştur**'a bas ([2.3](#23-a-new-campaign)).
5. Sohbette yapay zekâ uygulamanı ve modelini seç ([2.4](#24-connect-your-ai)): Claude Code için ücretli bir Claude planı, Codex için ücretsiz ya da ücretli bir ChatGPT hesabı gerekir. **Sohbeti aç**'a, sonra **Başla**'ya bas.

İlk yanıt birkaç dakika sürebilir. Sonra oyun yöneticisi nasıl oynamak istediğini sorar ve karakterini birlikte yaparsınız.

## 1. RPG Engine nedir <!-- icon: about -->

| Kim | Ne yapar |
|---|---|
| **Sen** | Karakterini oynarsın: karakterin ne yapar, ne söyler, neyi dener. |
| **Oyun yöneticisi** (yapay zekâ) | Hikâyeyi anlatır, diğer herkesi oynar, ne olacağına karar verir, atış ister. |
| **RPG Engine** | Dünyayı dosyalarda tutar, zarları atar, can puanını, parayı, zamanı ve mesafeleri sayar, sırları sen keşfedene kadar saklar. |

Dünya bir akşamdan ötekine aynı kalır. Yeni bir sohbette de, farklı bir yapay zekâyla da değişmez:

- **Söylenen şey doğru kalır.** Ölen kötü karakter ölü kalır.
- **Zarlar gerçektir.** Oyun yöneticisi onları değiştiremez. Tek istisna en kolay zorluk seviyesidir.
- **Sırlar sır kalır.** Oyun yöneticisi sana karakterinin bilmediği şeyi asla söylemez.
- **Dünya hareket eder.** Sen dinlenirken ya da yolculuk ederken tehditler ilerler.
- **Bir kampanya, bilgisayarındaki bir klasördür.** Dilediğin zaman bırak, sonra devam et.

Bir oyun, oyun sistemiyle gelir. Bugün bizim sistemimiz **beşinci sürüm**: ücretsiz System Reference Document 5.1'den gelir. Sistem olmadan serbest oynarsın: sayıları olmayan bir hikâye.

---

## 2. Başlarken <!-- icon: path -->

### 2.1 Neye ihtiyacın var

- Windows, macOS veya Linux yüklü bir bilgisayar.
- [nodejs.org](https://nodejs.org) adresinden **Node.js 24** veya daha yenisi.
- Yalnızca kurulum için bir **terminal**: Windows'ta Terminal ya da PowerShell; macOS'ta Terminal.
- Oyun yöneticisi için, kendi hesabınla bir **yapay zekâ uygulaması** ([2.4](#24-connect-your-ai)).

### 2.2 Kurulum

```text
npm install -g rpg-engine
rpg open
```

İlk satır RPG Engine'i kurar. npm kendini güncellemeyi önerirse bunu yok sayabilirsin.

`rpg open`, RPG Engine'in penceresini açar. İlk seferde masaüstüne ve menüne de bir simge ekler: bundan sonra RPG Engine'i simgesinden başlatırsın. Simgeyi kaldırmak için `rpg icon --remove` yaz.

Kurulum başarısız olursa `node --version` komutunun 24 ya da daha yüksek bir sürüm yazdığını kontrol et. Windows betiklerin çalıştırılmasının devre dışı olduğunu söylerse `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` yaz ve evet de. Windows'ta RPG Engine'i ve kampanyalarını içinde `&` olan yollardan uzak tut.

### 2.3 Yeni bir kampanya

**Yeni kampanya**'ya bas ve **Yeni bir hikâye** ya da **Hazır yazılmış bir macera** seçeneğini seç ([6](#6-your-own-adventure)). Bir **Ad**, bir **Dil** ve bir **Oyun sistemi** belirle. Gerisini oyun yöneticisi seninle birlikte yapar. **Oluştur**'a bas: kampanya kendi penceresinde açılır.

Oyun yöneticisi ve gösterge paneli kampanyanın dilini konuşur. Beşinci sürümün kural metni İngilizce, Fransızca, Almanca, İtalyanca ve İspanyolca olarak vardır; başka bir dilde oyun yöneticisi onu senin dilinde anlatır.

Kampanya, kullanıcı klasöründeki `RPG Engine` klasörünün içinde, kendi adıyla bir klasördür. Sonraki sefer kartına tıkla.

### 2.4 Yapay zekânı bağla

Oyun yöneticisi, bilgisayarındaki bir **yapay zekâ uygulamasında**, senin hesabınla çalışır. Uygulamayı hiçbir zaman kendin açmazsın: RPG Engine onu başlatır, sen de onun sayfasında oynarsın. claude.ai ya da ChatGPT gibi bir web sohbeti yetmez: oyun yöneticisinin kampanya dosyalarına erişmesi gerekir.

- **Claude Code**: ücretli bir Claude planı (Pro ya da üstü).
- **Codex**: ücretsiz ya da ücretli bir ChatGPT hesabı.
- **OpenCode**: hesap gerekmez; sınırlı bir süre için bazı ücretsiz modeller vardır ya da kendi sağlayıcının modellerini, yerel olanlar dahil, kullanabilirsin.
- **Antigravity**: bir Google hesabı; ücretsiz kullanımın haftalık sınırları vardır.

Sohbette uygulamayı, **Model**'i ve **Oyun yöneticisinin düşüncelerini** seç. Uygulama kurulu değilse ya da giriş yapmadıysan bir düğme onu kurar, giriş yaptırır ya da sitesini açar. RPG Engine parolanı asla görmez.

Bir oyun akşamı uzun bir sohbettir: en küçük planlarda akşam bitmeden sınıra ulaşabilirsin. Elindeki en büyük modelle oyna: küçük bir modeli sır vermeye ikna etmek daha kolaydır.

RPG Engine'i en çok **Claude Code** ile oynuyor ve test ediyoruz. Antigravity **deneme aşamasında**: oyundan çıkabilir ve sohbetlerini kapatamayacağın bir bellekte tutar. Orada yazdıkların Google'a gider; Google bunları insanlara okutabilir. RPG Engine bir Google ürünü değildir.

OpenCode'un bazı ücretsiz modelleri yazdıklarını kendilerini geliştirmek için kullanabilir, bazıları da bunları saklar: orada kişisel hiçbir şey yazma. Hangilerinin bunu yaptığı [OpenCode'un sayfasında](https://opencode.ai/docs/zen/) yazar.

### 2.5 İlk sohbet

**Sohbeti aç**'a, sonra **Başla**'ya bas. İlk yanıt birkaç dakika sürebilir. Sonra yeni bir kampanya üç aşamadan geçer:

1. **Ayarlar**: oyun yöneticisi nasıl oynamak istediğini her seferinde birkaç soruyla sorar: dünyanın ne kadar zor olduğu, karakterinin ölüp ölemeyeceği, bir kayda ne zaman dönebileceğin. Oyun yöneticisinin seçmesi için *Sen karar ver* yaz. Her şey sonradan değiştirilebilir.
2. **Sıfırıncı oturum**: karakterini oyun yöneticisiyle, bir masadaki gibi yaparsın. Karakter kağıdının hesaplarını RPG Engine yapar. Zaten bir karakterin varsa karakter kağıdını sohbete ataşla ekle ya da yapıştır.
3. **Oyun**: oyun yöneticisi ilk sahneyi kurar.

---

## 3. Oyun oynamak <!-- icon: chat -->

### 3.1 Oyun yöneticisiyle konuşmak

Karakterin ne yapıyor ya da ne söylüyorsa yaz:

> Han sahibine bu gece başka kimin uğradığını soruyorum.

Sen neyi denediğini söylersin, ne olacağını oyun yöneticisi söyler. Oyun yöneticisi karakterin adına asla karar vermez.

Hikâyenin dışına çıkmak için yazmadan önce alanın yanındaki kesik çizgili balona bas ya da `[OOC: …]` yaz (karakter dışı): *[OOC: Tutuşma nasıl işliyor?]* Oyun yöneticisine kuralları ya da gösterge panelinin nasıl çalıştığını sorabilirsin.

**Önemli karakterler** kendileri adına konuşur. Her biri yalnızca bildiklerini ve oradayken duyduklarını bilir; seni reddedebilir, yalan söyleyebilir ya da bir sır saklayabilir. Bunun önemli anlarda mı yoksa her replikte mi olacağını **Ayarlar**'da seçersin.

Oyun yöneticisi sana bir şey sorduğunda düğmeleriyle ya da kendi sözlerinle yanıtla. Karakter kağıdından da eylem yapabilirsin: bir silaha, büyüye ya da eşyaya tıkla ve ne yapacağını seç.

**Kalıcı emirler**: yoldaşlarına kalıcı olması gereken bir şey söyle, örneğin *Bundan sonra her zaman birini sağ bırakın*. Oyun yöneticisi bunu sen kaldırana kadar tutar.

**Halka**, alanın altında, modelin yanında durur ve oyun yöneticisinin önünde sohbetin ne kadarının durduğunu gösterir. Halkanın dolduğu sınırı aşınca oyun yöneticisi sohbeti özetler ve devam eder. Halka neredeyse dolduğunda sayfa yeni bir sohbet önerir ve oyun yöneticisi kampanyadan yeniden başlar.

### 3.2 Atışlar

Oyun yöneticisi atış istemeyi yalnızca sonuç belirsizse ve önemliyse yapar. Bir banner atışı gösterir: ona tıkla, zarlar düşer.

Zarlar RPG Engine'indir, oyun yöneticisinin değil. İstediğin zaman sorabilirsin: *[Şu atış gerçek miydi?]* Gizli bir atış için bile oyun yöneticisi, atışın sen sormadan önce yapıldığını kanıtlayabilir.

**Zarlar** ayarı fiziksel olduğunda kendi zarlarını at ve sonucu yaz: *[14 attım.]* Eğlence için, karakter kağıdından ya da **Serbest atış** ile yaptığın atışlar hiçbir zaman sayılmaz.

### 3.3 Sahneler, çatışmalar ve yolculuk

Hikâye **sahneler** halinde ilerler: bir çatışma, bir konuşma, bir yolculuk, bir dinlenme. Her sahnenin sonunda oyun kendiliğinden kaydeder ve sahne günlüğüne girer.

Bir çatışmada sırası sende olmayan her sırayı oyun yöneticisi oynar ve karar vermen gereken yerde durur.

Nereye gittiğini söyle, *Kuzeye, Rocca'ya giden yola çıkıyoruz*: RPG Engine mesafeyi ve günleri hesaplar, yolda bir şey olursa durur. Bu arada kötülerin planları sürer ve sen onların izlerini görürsün.

### 3.4 Kayıtlar

RPG Engine, her sahnenin sonunda kampanyayı kaydeder. Ne zaman geri dönebileceğine **Kayıtlar** ayarı karar verir:

- **Kalıcı ölüm**: asla.
- **Kontrol noktası**: son kayda, yalnızca karakterin ölünce.
- **serbest**: herhangi bir kayda; istediğin zaman kaydedebilirsin.

Her kipte sohbette ya da **Kayıtlar**'da baştan başlayabilirsin.

Geri döndükten sonra gösterge panelindeki sohbet kendiliğinden yeni bir sohbet açar, çünkü eski sohbet geri alınanı hâlâ hatırlar. Oyun yöneticisi de kayıttan devam eder. Açık bir sohbet yoksa bir sonraki açtığın sohbet oradan başlar.

### 3.5 Durmak ve devam etmek

İstediğin zaman dur: her şey zaten kayıtlıdır. Gösterge panelinin penceresini kapat; kısa süre sonra oyun durur. Hiçbir şey kaybolmaz.

Geri dönmek için RPG Engine'i simgesinden aç ve kampanyana tıkla. **Sohbete devam et**'e bas ve oyun yöneticisine yaz: hikâye kaldığınız yerden devam eder. Sonraki sefer başka bir yapay zekâ uygulaması da seçebilirsin.

### 3.6 Kısıtlamalar ve dur

**Sınırlar** oyunda asla yer almaz; **perdeler** yalnızca sahne dışında olur. Bunları **Ayarlar**'da belirlersin.

İstediğin an *[dur]* yaz: oyun yöneticisi o içeriği bırakır ve sınırlarına ekler.

### 3.7 Görseller

Oyun yöneticisi, **Görseller** ayarının belirlediği şekilde yerlerin, görevlerin ve kişilerin görsellerini, istersen karakterinin portresini de yaptırabilir. Görselleri yapay zekâ uygulaman, senin planınla yapar. **Kim yapıyor** bölümünden ElevenLabs gibi başka bir seçenek seçersen görselleri o yapar, yine oradaki planınla. Hiçbiri çıkmazsa **Ayarlar** bu bilgisayarın görsel yapıp yapamadığını söyler.

Karakterine ya da dünyanın bir sayfasına, sayfanın kendisinden, kendi görselini de verebilirsin.

### 3.8 Sohbetteki komutlar

Alanın başına `/` yaz: sohbet komutlarını listeler. Ok tuşlarıyla ve Enter ya da Tab ile birini seç ya da yazmaya devam et.

- `/roll 2d6+3`: eğlence için zar at; hiçbir şeyi etkilemez.
- `/ooc words`: oyunun dışından bir şey söyle. Tek başına `/ooc`, kesik çizgili balona basar.
- `/save name`: oyunu şimdi kaydet; ad yazmak isteğe bağlıdır.
- `/load`: kayıtları aç, birine geri dönmek için.
- `/new`: yeni bir sohbet başlat; önce oyun yöneticisi açık olanları not eder.
- `/sheet`, `/map`, `/journal`, `/notes`: o sayfayı aç.
- `/help`: kılavuzun bu bölümünü aç.

`/me` yazmak hiçbir şeyi değiştirmez: yazdığın her şey zaten karakterinin sözüdür. Komutlar oyun yöneticisine asla ulaşmaz; sohbetin tanımadığı bir `/` sözcüğü de gönderilmez.

---

## 4. Gösterge paneli <!-- icon: party -->

Oyununu gördüğün pencere. Yalnızca karakterinin bildiklerini gösterir.

- **Rol yapma**: oyun yöneticisiyle sohbet; sayfanın yanında değilse burada durur.
- **Grup**: karakter kağıdın, yoldaşlarının karakter kağıtları ve atışlar.
- **Sahne**: bulunduğun yer, orada kimlerin olduğu ve harita; çatışmada sıralar.
- **Günlük**: görevler, kitap olarak hikâye, geçmiş oturumlar (oyun sırasında gördüğün haliyle oyun yöneticisiyle sohbetlerin), yoldaşlarının günlükleri ve notların.
- **Dünya**: dünya haritası, karakterinin bildikleri, bulunan belgeler ve takvim.
- **Desteler**: oyunda bir deste kart ortaya çıkınca burada görünür. Oyunlar ve okumalar burada oynanır: oyun yöneticisi isteyince kartlara dokunursun. Sürmekte olan bir oyun yokken eğlence için karıştırıp çekebilirsin. Destenin arka yüzünü yeniden çizdirebilir ya da kendi görselini verebilirsin.
- **Kayıtlar**: geri dönmek ve baştan başlamak.
- **Ayarlar**: nasıl oynadığın ve sayfanın nasıl göründüğü.
- **Paketler**: oyun sistemi, uzantılar, kılavuzların ve güncellemeler: yeni bir RPG Engine çıktığında burada yazar.

**Dünya** haritasında bir şehir uzaktan bakınca bir simgedir: yakınlaştırınca mahallelerine, sokaklarına ve bloklarına açılır, içindeki yerlerle birlikte. Yalnızca karakterinin bildiği sokakları ve yerleri görürsün: gittiğin yerlerin yanındaki sokakları, şehrin haritasını bulduğunda da şehrin tamamını.

Sayfa bağlı olmadığını söylerse **Kampanyayı yeniden aç**'a bas.

Evde telefonundan, tabletinden ya da başka bir bilgisayardan oynamak için: **Ayarlar**'da **Gösterge paneli** altında **Telefon erişimi**'ni aç ve kodu cihazla tara; cihaz bilgisayarla aynı Wi-Fi'da olmalı. Bunu yalnızca bir kez yaparsın: cihaz eşleşmiş kalır ve sayfayı yer imlerine ekleyebilirsin. Bundan sonra erişim, sen kapatana kadar her oyunda kendiliğinden açılır. **Cihazları unut** hepsinin eşleşmesini kaldırır. Windows, Node.js'in ağı kullanıp kullanamayacağını sorabilir: özel ağlarda izin ver ve Wi-Fi'ı özel ağ olarak ayarla. Oyun şifrelenmeden gider: yalnızca evindeki gibi güvendiğin bir ağda kullan; asla herkese açık, otel ya da iş yeri Wi-Fi'ında kullanma. Oyun, bilgisayarın son penceresi kapanınca sona erer. Yönlendirici bilgisayara başka bir adres verirse yer imi artık oyunu açmaz: kodu yeniden tara.

**Tema**, sayfanın görünümünü değiştirir. **Paketler**'den bir tane ekle, sonra **Ayarlar**'da **Gösterge paneli** altında **Tema**'dan seç. Kendi temanı yapmak için temanın olmasını istediğin klasörde bir terminal açıp `rpg package new "My theme"` yaz: temanın klasörünü ve gerisini anlatan bir sayfa oluşturur. Gösterge paneli, kaydettiğin her değişikliği gösterir.

Bir tema sayfayı okumayı zorlaştırırsa adresinin sonuna `#/settings/page` ekle ve **Tema** altından başka bir tane seç.

---

## 5. Kurallar, kılavuzlar ve eklentiler <!-- icon: dice -->

Bir **Oyun sistemi**, tek bir oyunun verisidir: karakter kağıdı, yaratıklar, eşyalar, büyüler ve kurallar. RPG Engine karakter kağıdını hesaplar. Bir kuralın nasıl uygulanacağını ise oyun yöneticisi okur ve karar verir, tıpkı gerçek bir masada olduğu gibi.

**Beşinci baskı**, System Reference Document 5.1'in ücretsiz kurallarını içerir. Sahip olduğun bir kitaptaki içeriği de oynayabilirsin: oyun yöneticisi onu kampanyana yazar.

**Kılavuzların**: oyun yöneticisine nerede olduklarını söyle ya da klasörlerini **Paketler** bölümünden ekle. Oyun yöneticisi kuralları bu kılavuzlarda arar, kitabı ve sayfayı belirtir. RPG Engine kılavuzlarını asla değiştirmez ve hiçbir kampanyaya kopyalamaz.

**Ev kuralları**: oyun yöneticisine söyle, *[House rule: a natural 1 on an attack means you drop your weapon.]* Oyun yöneticisi kuralı aklında tutar. Bir kez verdiği karar bir sonraki sefer de geçerli olur.

**Eklentiler** oyuna bir şey katar, örneğin hava durumu. Onları kampanya oluştururken **Oyuna bir şey ekle** altından ya da sonradan **Paketler** bölümünden seç, ya da oyun yöneticisinden iste.

---

## 6. Kendi macerın <!-- icon: world -->

Yazılı bir dünya yoksa oyun yöneticisi senin ana fikrinden bir dünya kurar ve onu korur.

Hazır yazılmış bir macerayı oynamak için **Yeni kampanya**'ya, sonra **Hazır yazılmış bir macera**'ya bas: GitHub'da yayımlananlardan birini seç ya da maceranın bağlantısını veya `.zip` dosyasını ver. Ne olduğunu ve neler kurduğunu görürsün. Oyun sistemi gibi, maceranın kendisinin belirlediği şeyler sana sorulmaz. Macerayı başka bir dilde de oynayabilirsin: oyun yöneticisi senin dilinde konuşur, maceradaki adlar ise yazıldığı gibi kalır. **Yazarın önerisi** altında, maceraya daha iyi oynanması için eşlik eden eklentileri açabilirsin: her biri ne yaptığını ve önce neyi bilmen gerektiğini söyler, ayarları da hazır gelir. Kapalı bırakırsan onları sonradan **Paketler** bölümünde bulursun.

Sahip olduğun bir macerayı ya da kitabı oynamak için dosyasını sohbete ataşla ekle ve şunu yaz: *[Import this adventure as our campaign. Don't tell me anything that's in it.]* Ya da dosyanın yolunu yaz, örneğin `D:\Books\adventure.pdf`: kampanyanın dışındaki bir dosya ancak sen evet dedikten sonra okunur. En iyi metin, EPUB, Word ya da metni seçilebilen bir PDF olarak okunur.

Belgenin tamamı, onu okuyan yapay zekânın şirketine gider. Bir kampanya yalnızca bir kez oynanır: aynı macerayı yeniden oynamak için yeni bir kampanya oluştur.

### 6.1 Macera yazmak

Bir yapay zekâyla **Ortak yazar** olarak birlikte, kendin ya da başkaları oynasın diye bir macera da yazabilirsin. **Macera oluştur** düğmesine bas, bir **Ad**, bir **Dil** ve bir **Oyun sistemi** seç, sonra **Oluştur** düğmesine bas. Macera, `RPG Engine` içindeki `Adventures` klasörüne kaydedilir. RPG Engine penceresi onu **Yazılan maceralar** altında listeler.

Burada oyun oynanmaz: ortak yazar bütün sırları bilir ve onlardan açıkça söz eder. Sohbeti aç ve **Başla** düğmesine bas. Önce nasıl çalışacağınızda anlaşırsınız: her biriniz ne kadar yazacak ve bir şey eklenmeden önce neyi okuyacaksınız. Sonra ortak yazar bir öneride bulunur, senin evetini bekler, yazar ve neyi nereye yazdığını sana söyler. Notlarını, haritalarını ya da bir klasörün tamamını ataşla ekleyebilirsin: ortak yazar onları okur ve ne işe yaradıklarını sorar.

**Macera** sayfası, macerayı yönetecek kişi için hazırlanmış belgedir: bölümleri, kişileri ve hizipleri, sırları. Sen yazdıkça büyür ve **Dışa aktarmak için gerekli** olan eksikleri de gösterir. O boşluğu ortak yazara doldurtmak için satırın yanındaki **Ortak yazara sor** düğmesine bas.

Hiçbir eksik kalmayınca ortak yazardan macerayı dışa aktarmasını iste ya da **Paketler** bölümündeki **Dışa aktar…** düğmesine bas: elinde saklayabileceğin ya da başkalarına verebileceğin bir `.zip` dosyası olur. Oynamak için onunla bir **Yeni kampanya** başlat ve `.zip` dosyasını seç.

Kâğıda dökmek için **Dışa aktar…** düğmesinin yanındaki **Yazdır…** düğmesine bas: macera bir kitap gibi açılır. İçindekiler, haritalar, kullandığı oyun sisteminin değerleri ve en sonda oyunculara verilecek kâğıtlar yer alır; her kâğıt bir harita ya da bir mektuptur ve hiçbirinde sır yoktur. Kâğıdı ve sayfaları seç, sonra yazdır ya da PDF olarak kaydet. Henüz bitmemiş bir macera da elindekilerle yazdırılır.

---

## 7. Verilerin <!-- icon: lock -->

- Bir kampanya bir klasördür. Kampanyanın sırlarını, oyun yöneticisiyle yaptığın sohbetleri de içinde tutar: klasörü hiç açman gerekmez.
- RPG Engine yalnızca bu klasörde okur ve yazar. Kılavuzlarını sadece okur. Kampanyanın dışındaki başka her şeye ise ancak sen evet dedikten sonra, bilgisayarının bir penceresinde erişir.
- Gösterge panelinin sohbetinde oyun yöneticisi dosyalarından hiçbirini kendiliğinden açmaz.
- Yazdıkların, hesabının koşulları uyarınca, oyun yöneticisini oynayan modelin şirketine gider. Yerel bir modelle yazdıkların bilgisayarında kalır.
- Bizim olmayan bir oyun sistemi ya da eklenti, bilgisayarında çalışan koddur: yalnızca sen evet dersen gelir. Sadece güvendiğin yapımcılara evet de.
- **Ayarlar**'daki **GitHub'ı bağla**, kampanyanın bir kopyasını sana ait gizli bir depoda tutar ve senin için commit atar. Sohbetlerinin içeri girmesine yalnızca depo gizli kaldığı sürece izin ver.
- **Telefon erişimi** açıkken oyun, bilgisayardan telefona ev ağın üzerinden, şifrelenmeden ve hiçbir dış hizmete uğramadan gider: o ağdaki herkes oyunu okuyabilir.
- Gerçek bir şehir için haritayı gönderen hizmetler IP adresini ve aradığın yeri görür: arama için OpenStreetMap'inki, sokaklar için Cloudflare üzerinden Protomaps ya da o yanıt vermezse Source Cooperative. Sokaklar şehir başına bir kez istenir. Hangi arama hizmetinin kullanılacağını RPG Engine, projenin GitHub'daki sitesine, günde en fazla bir kez sorar: site IP adresini görür, başka hiçbir şey görmez. Kendi adresini ya da dosyanı kullanırsan yalnızca o görür.
- Hava durumu eklentisi bir kasabanın gerçek havasını gösterebilir. Sen **Ayarlar**'dan seçene kadar bu kapalıdır. Seçersen Open-Meteo, IP adresini ve o kasabayı görür. Hizmeti yalnızca ticari olmayan kullanım için ücretsizdir.
