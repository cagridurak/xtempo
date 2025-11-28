# Jira Tempo Alternative - Time Tracking

Modern, premium web uygulaması ile Jira worklog yönetimi. Tempo eklentisi ödeme gerektirmeden Jira API'leri üzerinden zaman takibi yapmanızı sağlar.

## ✨ Özellikler

- 🎨 **Modern Dark UI** - Glassmorphism efektleri ve vibrant gradientler
- 📅 **Haftalık Görünüm** - 7 günlük grid layout ile tüm worklog'ları görebilme
- ➕ **Kolay Worklog Ekleme** - Issue arama ve autocomplete ile hızlı kayıt
- ✏️ **Düzenleme/Silme** - Mevcut worklog'ları güncelleme ve silme
- 📊 **Özet İstatistikler** - Günlük, haftalık toplam süre takibi
- 🔍 **Issue Arama** - Gerçek zamanlı issue arama ve filtreleme
- 📱 **Responsive** - Mobile, tablet ve desktop uyumlu

## 🚀 Kurulum

### Gereksinimler

- Node.js (v14 veya üzeri)
- Jira Server/Data Center erişimi
- Jira kullanıcı hesabı ve şifresi (veya API token)

### Adımlar

1. **Bağımlılıkları yükleyin:**

```bash
npm install
```

2. **Environment dosyası oluşturun:**

`.env.example` dosyasını `.env` olarak kopyalayın:

```bash
cp .env.example .env
```

3. **Jira bilgilerinizi girin:**

`.env` dosyasını açın ve şu bilgileri doldurun:

```env
JIRA_URL=https://rdpm.****
JIRA_USERNAME=kullanici-adiniz
JIRA_PASSWORD=sifreniz
PORT=3000
```

4. **Uygulamayı başlatın:**

```bash
npm start
```

5. **Tarayıcınızda açın:**

```
http://localhost:3000
```

## 📖 Kullanım

### Worklog Ekleme

1. "Zaman Ekle" butonuna tıklayın veya istediğiniz günün altındaki "+ Ekle" butonunu kullanın
2. Issue key'i girin veya arama yapın (örn: PROJ-123)
3. Süreyi girin (örn: 2h, 1h 30m, 2.5h)
4. Tarih seçin (varsayılan bugün)
5. İsteğe bağlı açıklama ekleyin
6. "Kaydet" butonuna tıklayın

### Worklog Düzenleme

1. Düzenlemek istediğiniz worklog kartına tıklayın
2. Bilgileri güncelleyin
3. "Kaydet" ile onaylayın veya "Sil" ile silin

### Hafta Gezinme

- `<` ve `>` butonları ile önceki/sonraki haftaya geçin
- 📅 buton ile bugüne dönün


### API Endpoints

- `GET /api/user/current` - Mevcut kullanıcı bilgisi
- `GET /api/issues/search?q=query` - Issue arama
- `GET /api/worklogs?startDate=X&endDate=Y` - Worklog listesi
- `POST /api/worklogs` - Yeni worklog ekle
- `PUT /api/worklogs/:issueKey/:worklogId` - Worklog güncelle
- `DELETE /api/worklogs/:issueKey/:worklogId` - Worklog sil


## 🐛 Sorun Giderme

### "Authentication failed" hatası

- `.env` dosyasındaki kullanıcı adı ve şifrenin doğru olduğundan emin olun
- Jira URL'inin sonunda `/` olmadığından emin olun
- API token kullanıyorsanız, token'ın geçerli olduğundan emin olun

### Worklog'lar görünmüyor

- Jira'da time tracking özelliğinin aktif olduğunu kontrol edin
- İlgili projelerde worklog yetkilerinizin olduğunu doğrulayın
- Browser console'da hata mesajlarını kontrol edin

### Issue arama çalışmıyor

- Jira'da ilgili projelere erişim yetkileriniz olduğunu kontrol edin
- JQL sorgu izinlerinizin olduğunu doğrulayın


**Not:** Bu uygulama Atlassian Tempo'nun resmi bir alternatifi değildir. Jira'nın public API'lerini kullanan bağımsız bir araçtır.
