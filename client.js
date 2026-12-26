window.__ModuleLoader__.load({
  id: 'dsh-session-captain-seologia',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    let createPortal = null;
    try {
      const ReactDOM = require('react-dom');
      createPortal = ReactDOM ? (ReactDOM.createPortal || (ReactDOM.default && ReactDOM.default.createPortal)) : null;
    } catch (e) { createPortal = null; }
    // TEMP diagnostics: forward client render errors to a host log file.
    try {
      if (typeof window !== 'undefined' && !window.__scDiagInstalled) {
        window.__scDiagInstalled = true;
        const diagSend = (payload) => {
          try { fetch('/session-captain/client-diag', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => {}); } catch (e) { /* ignore */ }
        };
        const fmtArg = (a) => {
          try {
            if (a instanceof Error) return (a.stack || a.message || String(a));
            if (typeof a === 'string') return a;
            return JSON.stringify(a);
          } catch (e) { return String(a); }
        };
        const origConsoleError = console.error.bind(console);
        console.error = function(...args) {
          try { diagSend({ kind: 'console.error', message: args.map(fmtArg).join(' ').slice(0, 12000), href: String(location.href) }); } catch (e) { /* ignore */ }
          return origConsoleError(...args);
        };
        window.addEventListener('error', (ev) => {
          try { diagSend({ kind: 'window.error', message: String(ev.message || ''), stack: ev.error && ev.error.stack ? String(ev.error.stack) : '', href: String(location.href) }); } catch (e) { /* ignore */ }
        });
        window.addEventListener('unhandledrejection', (ev) => {
          try { const r = ev.reason; diagSend({ kind: 'unhandledrejection', message: r && r.stack ? String(r.stack) : String(r), href: String(location.href) }); } catch (e) { /* ignore */ }
        });
        diagSend({ kind: 'client module loaded', href: String(location.href) });
      }
    } catch (e) { /* ignore */ }
    const NS = 'settings.sessionCaptain';
    const TOOLS = {
      admin: ['captain_project_create', 'captain_project_list', 'captain_project_update', 'captain_project_delete', 'captain_set_director', 'captain_list_sessions'],
      captain: ['captain_status', 'captain_message', 'captain_interrupt', 'captain_redirect', 'captain_find_sessions', 'captain_delegate'],
      executor: ['executor_report'],
      director: ['director_report', 'director_delegate'],
      adviser: ['adviser_overview', 'adviser_memo', 'adviser_decisions', 'adviser_ask'],
    };
    const DICTS = {"en":{"title":"Session captain","intro":"Coordinate several sessions as one project.","roleCaptain":"Captain — leads a project.","roleExecutor":"Executor — works on tasks and reports progress.","roleDirector":"Director — orchestrates all projects.","toolsTitle":"Tools","adminTitle":"Project management","captainTitle":"Captain / Director","executorTitle":"Executor","directorTitle":"Director","howTitle":"How to use","how1":"Run captain_project_create to become a Captain.","how2":"Add Executors with captain_project_update.","how3":"Assign work with captain_delegate — it reuses or creates sessions.","loopTitle":"Loop avoidance","loop":"Repeated identical tool calls or answers trigger an approach change; after several interventions the session is interrupted. Time budgets and attempt limits apply per role."},"ru":{"title":"Капитан сессий","intro":"Координируйте несколько сессий как один проект.","roleCaptain":"Капитан — ведёт проект.","roleExecutor":"Исполнитель — выполняет задачи и докладывает о ходе.","roleDirector":"Директор — оркеструет все проекты.","toolsTitle":"Инструменты","adminTitle":"Управление проектом","captainTitle":"Капитан / Директор","executorTitle":"Исполнитель","directorTitle":"Директор","howTitle":"Как пользоваться","how1":"Вызовите captain_project_create, чтобы стать капитаном.","how2":"Добавьте исполнителей через captain_project_update.","how3":"Поручайте работу через captain_delegate — плагин переиспользует или создаёт сессии.","loopTitle":"Защита от зацикливания","loop":"Повтор одинаковых вызовов инструментов или ответов вызывает смену подхода; после нескольких вмешательств сессия прерывается. Лимиты времени и попыток применяются по ролям."},"fr":{"title":"Capitaine de sessions","intro":"Coordonnez plusieurs sessions comme un seul projet.","roleCaptain":"Capitaine — dirige un projet.","roleExecutor":"Exécutant — travaille et rend compte de la progression.","roleDirector":"Directeur — orchestre tous les projets.","toolsTitle":"Outils","adminTitle":"Gestion de projet","captainTitle":"Capitaine / Directeur","executorTitle":"Exécutant","directorTitle":"Directeur","howTitle":"Utilisation","how1":"Lancez captain_project_create pour devenir Capitaine.","how2":"Ajoutez des Exécutants avec captain_project_update.","how3":"Attribuez du travail avec captain_delegate — il réutilise ou crée des sessions.","loopTitle":"Anti-bouclage","loop":"Des appels d'outils ou des réponses identiques répétés déclenchent un changement d'approche ; après plusieurs interventions, la session est interrompue. Budgets de temps et limites de tentatives s'appliquent par rôle."},"de":{"title":"Sitzungs-Kapitän","intro":"Koordinieren Sie mehrere Sitzungen als ein Projekt.","roleCaptain":"Kapitän — leitet ein Projekt.","roleExecutor":"Ausführender — arbeitet und meldet Fortschritt.","roleDirector":"Direktor — orchestriert alle Projekte.","toolsTitle":"Werkzeuge","adminTitle":"Projektverwaltung","captainTitle":"Kapitän / Direktor","executorTitle":"Ausführender","directorTitle":"Direktor","howTitle":"Verwendung","how1":"Führen Sie captain_project_create aus, um Kapitän zu werden.","how2":"Fügen Sie Ausführende mit captain_project_update hinzu.","how3":"Weisen Sie Arbeit mit captain_delegate zu — es nutzt oder erstellt Sitzungen.","loopTitle":"Schleifenvermeidung","loop":"Wiederholte identische Werkzeugaufrufe oder Antworten lösen einen Ansatzwechsel aus; nach mehreren Eingriffen wird die Sitzung unterbrochen. Zeitbudgets und Versuchslimits gelten pro Rolle."},"es":{"title":"Capitán de sesiones","intro":"Coordine varias sesiones como un solo proyecto.","roleCaptain":"Capitán — dirige un proyecto.","roleExecutor":"Ejecutor — trabaja e informa del progreso.","roleDirector":"Director — orquesta todos los proyectos.","toolsTitle":"Herramientas","adminTitle":"Gestión del proyecto","captainTitle":"Capitán / Director","executorTitle":"Ejecutor","directorTitle":"Director","howTitle":"Cómo usar","how1":"Ejecute captain_project_create para convertirse en Capitán.","how2":"Añada Ejecutores con captain_project_update.","how3":"Asigne trabajo con captain_delegate: reutiliza o crea sesiones.","loopTitle":"Prevención de bucles","loop":"Llamadas a herramientas o respuestas idénticas repetidas provocan un cambio de enfoque; tras varias intervenciones la sesión se interrumpe. Los presupuestos de tiempo y los límites de intentos se aplican por rol."},"pt":{"title":"Capitão de sessões","intro":"Coordene várias sessões como um único projeto.","roleCaptain":"Capitão — lidera um projeto.","roleExecutor":"Executor — trabalha e relata o progresso.","roleDirector":"Diretor — orquestra todos os projetos.","toolsTitle":"Ferramentas","adminTitle":"Gestão do projeto","captainTitle":"Capitão / Diretor","executorTitle":"Executor","directorTitle":"Diretor","howTitle":"Como usar","how1":"Execute captain_project_create para se tornar Capitão.","how2":"Adicione Executores com captain_project_update.","how3":"Atribua trabalho com captain_delegate — reutiliza ou cria sessões.","loopTitle":"Prevenção de loops","loop":"Chamadas de ferramenta ou respostas idênticas repetidas provocam mudança de abordagem; após várias intervenções a sessão é interrompida. Limites de tempo e de tentativas aplicam-se por função."},"it":{"title":"Capitano delle sessioni","intro":"Coordina più sessioni come un unico progetto.","roleCaptain":"Capitano — guida un progetto.","roleExecutor":"Esecutore — lavora e riferisce i progressi.","roleDirector":"Direttore — orchestra tutti i progetti.","toolsTitle":"Strumenti","adminTitle":"Gestione progetto","captainTitle":"Capitano / Direttore","executorTitle":"Esecutore","directorTitle":"Direttore","howTitle":"Come si usa","how1":"Esegui captain_project_create per diventare Capitano.","how2":"Aggiungi Esecutori con captain_project_update.","how3":"Assegna lavoro con captain_delegate — riusa o crea sessioni.","loopTitle":"Anti-ciclo","loop":"Chiamate a strumenti o risposte identiche ripetute attivano un cambio di approccio; dopo diversi interventi la sessione viene interrotta. Limiti di tempo e di tentativi valgono per ruolo."},"zh":{"title":"会话队长","intro":"将多个会话协调为一个项目。","roleCaptain":"队长 — 领导一个项目。","roleExecutor":"执行者 — 完成任务并汇报进度。","roleDirector":"总监 — 编排所有项目。","toolsTitle":"工具","adminTitle":"项目管理","captainTitle":"队长 / 总监","executorTitle":"执行者","directorTitle":"总监","howTitle":"使用方法","how1":"运行 captain_project_create 成为队长。","how2":"用 captain_project_update 添加执行者。","how3":"用 captain_delegate 分配工作——复用或创建会话。","loopTitle":"防循环","loop":"重复相同的工具调用或回答会触发方法改变；多次干预后会话会被中断。时间预算和尝试限制按角色生效。"},"ja":{"title":"セッションキャプテン","intro":"複数のセッションを1つのプロジェクトとして調整します。","roleCaptain":"キャプテン — プロジェクトを率います。","roleExecutor":"実行役 — タスクをこなし進捗を報告します。","roleDirector":"ディレクター — 全プロジェクトを編成します。","toolsTitle":"ツール","adminTitle":"プロジェクト管理","captainTitle":"キャプテン / ディレクター","executorTitle":"実行役","directorTitle":"ディレクター","howTitle":"使い方","how1":"captain_project_create を実行してキャプテンになります。","how2":"captain_project_update で実行役を追加します。","how3":"captain_delegate で作業を割り当てます（再利用または作成）。","loopTitle":"ループ回避","loop":"同じツール呼び出しや回答の繰り返しでアプローチ変更を促し、複数回の介入後はセッションを中断します。時間予算と試行回数制限は役割ごとに適用されます。"},"ko":{"title":"세션 캡틴","intro":"여러 세션을 하나의 프로젝트로 조정합니다.","roleCaptain":"캡틴 — 프로젝트를 이끕니다.","roleExecutor":"실행자 — 작업을 수행하고 진행 상황을 보고합니다.","roleDirector":"디렉터 — 모든 프로젝트를 조율합니다.","toolsTitle":"도구","adminTitle":"프로젝트 관리","captainTitle":"캡틴 / 디렉터","executorTitle":"실행자","directorTitle":"디렉터","howTitle":"사용법","how1":"captain_project_create를 실행해 캡틴이 됩니다.","how2":"captain_project_update로 실행자를 추가합니다.","how3":"captain_delegate로 작업을 할당합니다(재사용 또는 생성).","loopTitle":"루프 방지","loop":"동일한 도구 호출이나 답변이 반복되면 접근 방식 변경을 유도하고, 여러 번 개입 후 세션을 중단합니다. 시간 예산과 시도 횟수 제한은 역할별로 적용됩니다."},"hi":{"title":"सत्र कप्तान","intro":"कई सत्रों को एक परियोजना के रूप में समन्वित करें।","roleCaptain":"कप्तान — परियोजना का नेतृत्व करता है।","roleExecutor":"निष्पादक — कार्य करता है और प्रगति बताता है।","roleDirector":"निदेशक — सभी परियोजनाओं का संचालन करता है।","toolsTitle":"उपकरण","adminTitle":"परियोजना प्रबंधन","captainTitle":"कप्तान / निदेशक","executorTitle":"निष्पादक","directorTitle":"निदेशक","howTitle":"उपयोग कैसे करें","how1":"कप्तान बनने के लिए captain_project_create चलाएँ।","how2":"captain_project_update से निष्पादक जोड़ें।","how3":"captain_delegate से कार्य सौंपें — यह सत्रों का पुनःउपयोग या निर्माण करता है।","loopTitle":"लूप रोकथाम","loop":"बार-बार समान टूल कॉल या उत्तर दृष्टिकोण बदलने की प्रेरणा देते हैं; कई हस्तक्षेपों के बाद सत्र रोक दिया जाता है। समय बजट और प्रयास सीमाएँ भूमिका के अनुसार लागू होती हैं।"},"ar":{"title":"قائد الجلسات","intro":"نسّق عدة جلسات كمشروع واحد.","roleCaptain":"القائد — يقود المشروع.","roleExecutor":"المنفّذ — يعمل ويبلغ عن التقدم.","roleDirector":"المدير — ينسّق جميع المشاريع.","toolsTitle":"الأدوات","adminTitle":"إدارة المشروع","captainTitle":"القائد / المدير","executorTitle":"المنفّذ","directorTitle":"المدير","howTitle":"كيفية الاستخدام","how1":"شغّل captain_project_create لتصبح قائدًا.","how2":"أضف منفّذين عبر captain_project_update.","how3":"أسنِد العمل عبر captain_delegate — يعيد استخدام الجلسات أو ينشئها.","loopTitle":"منع التكرار","loop":"تكرار نفس استدعاءات الأدوات أو الإجابات يدفع إلى تغيير النهج؛ وبعد عدة تدخلات تُوقَف الجلسة. تنطبق موازنات الوقت وحدود المحاولات حسب الدور."},"bn":{"title":"সেশন ক্যাপ্টেন","intro":"একাধিক সেশনকে একটি প্রকল্প হিসেবে সমন্বয় করুন।","roleCaptain":"ক্যাপ্টেন — প্রকল্প পরিচালনা করে।","roleExecutor":"নির্বাহক — কাজ করে ও অগ্রগতি জানায়।","roleDirector":"পরিচালক — সব প্রকল্প পরিচালনা করে।","toolsTitle":"সরঞ্জাম","adminTitle":"প্রকল্প ব্যবস্থাপনা","captainTitle":"ক্যাপ্টেন / পরিচালক","executorTitle":"নির্বাহক","directorTitle":"পরিচালক","howTitle":"ব্যবহারের নিয়ম","how1":"ক্যাপ্টেন হতে captain_project_create চালান।","how2":"captain_project_update দিয়ে নির্বাহক যোগ করুন।","how3":"captain_delegate দিয়ে কাজ বণ্টন করুন — এটি সেশন পুনঃব্যবহার বা তৈরি করে।","loopTitle":"লুপ প্রতিরোধ","loop":"একই টুল কল বা উত্তরের পুনরাবৃত্তি পদ্ধতি বদলাতে বলে; কয়েকবার হস্তক্ষেপের পর সেশন বন্ধ হয়। সময় বাজেট ও প্রচেষ্টা সীমা ভূমিকা অনুযায়ী প্রযোজ্য।"},"ur":{"title":"سیشن کیپٹن","intro":"کئی سییشنز کو ایک پروجیکٹ کے طور پر مربوط کریں۔","roleCaptain":"کیپٹن — پروجیکٹ کی قیادت کرتا ہے۔","roleExecutor":"ایگزیکیوٹر — کام کرتا ہے اور پیشرفت بتاتا ہے۔","roleDirector":"ڈائریکٹر — تمام پروجیکٹس کو ترتیب دیتا ہے۔","toolsTitle":"اوزار","adminTitle":"پروجیکٹ انتظام","captainTitle":"کیپٹن / ڈائریکٹر","executorTitle":"ایگزیکیوٹر","directorTitle":"ڈائریکٹر","howTitle":"استعمال کا طریقہ","how1":"کیپٹن بننے کے لیے captain_project_create چلائیں۔","how2":"captain_project_update سے ایگزیکیوٹر شامل کریں۔","how3":"captain_delegate سے کام تفویض کریں — یہ سییشنز دوبارہ استعمال یا تخلیق کرتا ہے۔","loopTitle":"لوپ روک تھام","loop":"ایک جیسے ٹول کالز یا جوابات کی تکرار طریقہ بدلنے کا کہتی ہے؛ کئی مداخلتوں کے بعد سییشن روک دی جاتی ہے۔ وقت کے بجٹ اور کوشش کی حدیں کردار کے مطابق لاگو ہوتی ہیں۔"},"tr":{"title":"Oturum kaptanı","intro":"Birden çok oturumu tek bir proje olarak koordine edin.","roleCaptain":"Kaptan — projeyi yönetir.","roleExecutor":"Yürütücü — işleri yapar ve ilerlemeyi bildirir.","roleDirector":"Direktör — tüm projeleri düzenler.","toolsTitle":"Araçlar","adminTitle":"Proje yönetimi","captainTitle":"Kaptan / Direktör","executorTitle":"Yürütücü","directorTitle":"Direktör","howTitle":"Kullanım","how1":"Kaptan olmak için captain_project_create çalıştırın.","how2":"captain_project_update ile Yürütücüler ekleyin.","how3":"captain_delegate ile iş atayın — oturumları yeniden kullanır veya oluşturur.","loopTitle":"Döngü önleme","loop":"Tekrarlanan aynı araç çağrıları veya yanıtlar yaklaşım değişikliğini tetikler; birkaç müdahaleden sonra oturum durdurulur. Zaman bütçeleri ve deneme sınırları role göre uygulanır."},"vi":{"title":"Thuyền trưởng phiên","intro":"Điều phối nhiều phiên như một dự án.","roleCaptain":"Thuyền trưởng — dẫn dắt một dự án.","roleExecutor":"Người thực thi — làm việc và báo cáo tiến độ.","roleDirector":"Giám đốc — điều phối mọi dự án.","toolsTitle":"Công cụ","adminTitle":"Quản lý dự án","captainTitle":"Thuyền trưởng / Giám đốc","executorTitle":"Người thực thi","directorTitle":"Giám đốc","howTitle":"Cách dùng","how1":"Chạy captain_project_create để trở thành Thuyền trưởng.","how2":"Thêm Người thực thi bằng captain_project_update.","how3":"Giao việc bằng captain_delegate — tái sử dụng hoặc tạo phiên.","loopTitle":"Chống lặp","loop":"Các lời gọi công cụ hoặc câu trả lời giống nhau lặp lại kích hoạt đổi cách tiếp cận; sau vài lần can thiệp, phiên bị dừng. Ngân sách thời gian và giới hạn lần thử áp dụng theo vai trò."},"fa":{"title":"کاپیتان جلسه‌ها","intro":"چند جلسه را به‌صورت یک پروژه هماهنگ کنید.","roleCaptain":"کاپیتان — پروژه را هدایت می‌کند.","roleExecutor":"مجری — کار می‌کند و پیشرفت را گزارش می‌دهد.","roleDirector":"مدیر — همه پروژه‌ها را هماهنگ می‌سازد.","toolsTitle":"ابزارها","adminTitle":"مدیریت پروژه","captainTitle":"کاپیتان / مدیر","executorTitle":"مجری","directorTitle":"مدیر","howTitle":"روش استفاده","how1":"برای کاپیتان شدن captain_project_create را اجرا کنید.","how2":"با captain_project_update مجری‌ها را اضافه کنید.","how3":"با captain_delegate کار واگذار کنید — جلسه‌ها را بازاستفاده یا ایجاد می‌کند.","loopTitle":"جلوگیری از حلقه","loop":"تکرار فراخوانی‌های یکسان ابزار یا پاسخ‌های یکسان، تغییر رویکرد را آغاز می‌کند؛ پس از چند مداخله، جلسه متوقف می‌شود. بودجه زمانی و محدودیت تلاش بر اساس نقش اعمال می‌شود."},"id":{"title":"Kaptan sesi","intro":"Koordinasikan beberapa sesi sebagai satu proyek.","roleCaptain":"Kaptan — memimpin sebuah proyek.","roleExecutor":"Pelaksana — mengerjakan tugas dan melaporkan kemajuan.","roleDirector":"Direktur — mengatur semua proyek.","toolsTitle":"Alat","adminTitle":"Manajemen proyek","captainTitle":"Kaptan / Direktur","executorTitle":"Pelaksana","directorTitle":"Direktur","howTitle":"Cara pakai","how1":"Jalankan captain_project_create untuk menjadi Kaptan.","how2":"Tambahkan Pelaksana dengan captain_project_update.","how3":"Tetapkan pekerjaan dengan captain_delegate — memakai ulang atau membuat sesi.","loopTitle":"Pencegahan perulangan","loop":"Panggilan alat atau jawaban yang sama berulang memicu perubahan pendekatan; setelah beberapa intervensi, sesi dihentikan. Anggaran waktu dan batas percobaan berlaku per peran."},"ms":{"title":"Kapten sesi","intro":"Selaraskan beberapa sesi sebagai satu projek.","roleCaptain":"Kapten — menerajui projek.","roleExecutor":"Pelaksana — bekerja dan melaporkan kemajuan.","roleDirector":"Pengarah — mengatur semua projek.","toolsTitle":"Alat","adminTitle":"Pengurusan projek","captainTitle":"Kapten / Pengarah","executorTitle":"Pelaksana","directorTitle":"Pengarah","howTitle":"Cara guna","how1":"Jalankan captain_project_create untuk menjadi Kapten.","how2":"Tambah Pelaksana dengan captain_project_update.","how3":"Agih kerja dengan captain_delegate — guna semula atau cipta sesi.","loopTitle":"Pencegahan gelung","loop":"Panggilan alat atau jawapan sama yang berulang mencetus perubahan pendekatan; selepas beberapa campur tangan, sesi dihentikan. Bajet masa dan had percubaan terpakai mengikut peranan."},"th":{"title":"กัปตันเซสชัน","intro":"ประสานหลายเซสชันเป็นหนึ่งโครงการ","roleCaptain":"กัปตัน — นำโครงการ","roleExecutor":"ผู้ปฏิบัติงาน — ทำงานและรายงานความคืบหน้า","roleDirector":"ผู้อำนวยการ — ประสานทุกโครงการ","toolsTitle":"เครื่องมือ","adminTitle":"การจัดการโครงการ","captainTitle":"กัปตัน / ผู้อำนวยการ","executorTitle":"ผู้ปฏิบัติงาน","directorTitle":"ผู้อำนวยการ","howTitle":"วิธีใช้","how1":"เรียกใช้ captain_project_create เพื่อเป็นกัปตัน","how2":"เพิ่มผู้ปฏิบัติงานด้วย captain_project_update","how3":"มอบงานด้วย captain_delegate — ใช้ซ้ำหรือสร้างเซสชัน","loopTitle":"ป้องกันการวนซ้ำ","loop":"การเรียกเครื่องมือหรือคำตอบเดิมซ้ำ ๆ จะกระตุ้นให้เปลี่ยนแนวทาง หลังการแทรกแซงหลายครั้งเซสชันจะถูกหยุด งบประมาณเวลาและขีดจำกัดความพยายามใช้ตามบทบาท"},"sw":{"title":"Nahodha wa vikao","intro":"Ratibu vikao kadhaa kama mradi mmoja.","roleCaptain":"Nahodha — huongoza mradi.","roleExecutor":"Mtekelezaji — hufanya kazi na kuripoti maendeleo.","roleDirector":"Mkurugenzi — hupanga miradi yote.","toolsTitle":"Zana","adminTitle":"Usimamizi wa mradi","captainTitle":"Nahodha / Mkurugenzi","executorTitle":"Mtekelezaji","directorTitle":"Mkurugenzi","howTitle":"Jinsi ya kutumia","how1":"Endesha captain_project_create ili kuwa Nahodha.","how2":"Ongeza Watekelezaji kwa captain_project_update.","how3":"Gawa kazi kwa captain_delegate — hutumia tena au huunda vikao.","loopTitle":"Kuzuia mzunguko","loop":"Miito ya zana au majibu yanayofanana yanayojirudia huchochea mabadiliko ya mbinu; baada ya kuingilia mara kadhaa kikao kinasimamishwa. Bajeti za muda na vikomo vya majaribio hutumika kwa kila nafasi."},"nl":{"title":"Sessiekapitein","intro":"Coördineer meerdere sessies als één project.","roleCaptain":"Kapitein — leidt een project.","roleExecutor":"Uitvoerder — werkt en rapporteert de voortgang.","roleDirector":"Directeur — orkestreert alle projecten.","toolsTitle":"Hulpmiddelen","adminTitle":"Projectbeheer","captainTitle":"Kapitein / Directeur","executorTitle":"Uitvoerder","directorTitle":"Directeur","howTitle":"Gebruik","how1":"Voer captain_project_create uit om Kapitein te worden.","how2":"Voeg Uitvoerders toe met captain_project_update.","how3":"Wijs werk toe met captain_delegate — hergebruikt of maakt sessies.","loopTitle":"Lusvermijding","loop":"Herhaalde identieke tool-aanroepen of antwoorden leiden tot een andere aanpak; na enkele ingrepen wordt de sessie onderbroken. Tijdbudgetten en pogingslimieten gelden per rol."},"pl":{"title":"Kapitan sesji","intro":"Koordynuj kilka sesji jako jeden projekt.","roleCaptain":"Kapitan — prowadzi projekt.","roleExecutor":"Wykonawca — pracuje i raportuje postępy.","roleDirector":"Dyrektor — orkiestruje wszystkie projekty.","toolsTitle":"Narzędzia","adminTitle":"Zarządzanie projektem","captainTitle":"Kapitan / Dyrektor","executorTitle":"Wykonawca","directorTitle":"Dyrektor","howTitle":"Jak używać","how1":"Uruchom captain_project_create, aby zostać Kapitanem.","how2":"Dodaj Wykonawców przez captain_project_update.","how3":"Przydzielaj pracę przez captain_delegate — ponownie używa lub tworzy sesje.","loopTitle":"Zapobieganie pętlom","loop":"Powtarzające się identyczne wywołania narzędzi lub odpowiedzi wywołują zmianę podejścia; po kilku interwencjach sesja jest przerywana. Budżety czasu i limity prób obowiązują według roli."},"uk":{"title":"Капітан сесій","intro":"Координуйте кілька сесій як один проєкт.","roleCaptain":"Капітан — веде проєкт.","roleExecutor":"Виконавець — працює та звітує про прогрес.","roleDirector":"Директор — оркеструє всі проєкти.","toolsTitle":"Інструменти","adminTitle":"Керування проєктом","captainTitle":"Капітан / Директор","executorTitle":"Виконавець","directorTitle":"Директор","howTitle":"Як користуватися","how1":"Запустіть captain_project_create, щоб стати капітаном.","how2":"Додайте виконавців через captain_project_update.","how3":"Доручайте роботу через captain_delegate — перевикористовує або створює сесії.","loopTitle":"Захист від зациклення","loop":"Повторення однакових викликів інструментів або відповідей викликає зміну підходу; після кількох втручань сесію переривають. Ліміти часу та спроб діють за ролями."},"cs":{"title":"Kapitán relací","intro":"Koordinujte několik relací jako jeden projekt.","roleCaptain":"Kapitán — vede projekt.","roleExecutor":"Vykonavatel — pracuje a hlásí postup.","roleDirector":"Ředitel — orchestruje všechny projekty.","toolsTitle":"Nástroje","adminTitle":"Správa projektu","captainTitle":"Kapitán / Ředitel","executorTitle":"Vykonavatel","directorTitle":"Ředitel","howTitle":"Jak používat","how1":"Spusťte captain_project_create, abyste se stali Kapitánem.","how2":"Přidejte Vykonavatele pomocí captain_project_update.","how3":"Přidělujte práci pomocí captain_delegate — znovu používá nebo vytváří relace.","loopTitle":"Prevence zacyklení","loop":"Opakovaná stejná volání nástrojů nebo odpovědi spouštějí změnu přístupu; po několika zásazích je relace přerušena. Časové rozpočty a limity pokusů platí podle role."},"sk":{"title":"Kapitán relácií","intro":"Koordinujte niekoľko relácií ako jeden projekt.","roleCaptain":"Kapitán — vedie projekt.","roleExecutor":"Vykonávateľ — pracuje a hlási postup.","roleDirector":"Riaditeľ — orchestruje všetky projekty.","toolsTitle":"Nástroje","adminTitle":"Správa projektu","captainTitle":"Kapitán / Riaditeľ","executorTitle":"Vykonávateľ","directorTitle":"Riaditeľ","howTitle":"Ako používať","how1":"Spustite captain_project_create, aby ste sa stali Kapitánom.","how2":"Pridajte Vykonávateľov pomocou captain_project_update.","how3":"Prideľujte prácu pomocou captain_delegate — opätovne používa alebo vytvára relácie.","loopTitle":"Prevencia zacyklenia","loop":"Opakované rovnaké volania nástrojov alebo odpovede spúšťajú zmenu prístupu; po niekoľkých zásahoch je relácia prerušená. Časové rozpočty a limity pokusov platia podľa roly."},"hu":{"title":"Munkamenet-kapitány","intro":"Hangoljon össze több munkamenetet egyetlen projektként.","roleCaptain":"Kapitány — vezeti a projektet.","roleExecutor":"Végrehajtó — dolgozik és jelent a haladásról.","roleDirector":"Igazgató — minden projektet vezényel.","toolsTitle":"Eszközök","adminTitle":"Projektkezelés","captainTitle":"Kapitány / Igazgató","executorTitle":"Végrehajtó","directorTitle":"Igazgató","howTitle":"Használat","how1":"Futtassa a captain_project_create parancsot, hogy Kapitány legyen.","how2":"Adjon hozzá Végrehajtókat a captain_project_update segítségével.","how3":"Osszon ki munkát a captain_delegate segítségével — újrahasznosít vagy létrehoz munkameneteket.","loopTitle":"Hurokmegelőzés","loop":"Az ismétlődő azonos eszközhívások vagy válaszok megközelítés-váltást váltanak ki; több beavatkozás után a munkamenet megszakad. Az időkeretek és a kísérleti korlátok szerepenként érvényesek."},"ro":{"title":"Căpitan de sesiuni","intro":"Coordonați mai multe sesiuni ca un singur proiect.","roleCaptain":"Căpitan — conduce un proiect.","roleExecutor":"Executor — lucrează și raportează progresul.","roleDirector":"Director — orchestrează toate proiectele.","toolsTitle":"Instrumente","adminTitle":"Gestionarea proiectului","captainTitle":"Căpitan / Director","executorTitle":"Executor","directorTitle":"Director","howTitle":"Cum se folosește","how1":"Rulați captain_project_create pentru a deveni Căpitan.","how2":"Adăugați Executori cu captain_project_update.","how3":"Atribuiți lucrări cu captain_delegate — reutilizează sau creează sesiuni.","loopTitle":"Prevenirea buclelor","loop":"Apelurile de instrumente sau răspunsurile identice repetate declanșează schimbarea abordării; după câteva intervenții sesiunea este întreruptă. Bugetele de timp și limitele de încercări se aplică pe rol."},"bg":{"title":"Капитан на сесиите","intro":"Координирайте няколко сесии като един проект.","roleCaptain":"Капитан — ръководи проект.","roleExecutor":"Изпълнител — работи и докладва напредъка.","roleDirector":"Директор — оркестрира всички проекти.","toolsTitle":"Инструменти","adminTitle":"Управление на проекта","captainTitle":"Капитан / Директор","executorTitle":"Изпълнител","directorTitle":"Директор","howTitle":"Как се използва","how1":"Стартирайте captain_project_create, за да станете Капитан.","how2":"Добавете Изпълнители с captain_project_update.","how3":"Възлагайте работа с captain_delegate — използва повторно или създава сесии.","loopTitle":"Предотвратяване на цикли","loop":"Повтарящите се еднакви извиквания на инструменти или отговори предизвикват смяна на подхода; след няколко намеси сесията се прекъсва. Времевите бюджети и лимитите за опити важат според ролята."},"el":{"title":"Κυβερνήτης συνεδριών","intro":"Συντονίστε πολλές συνεδρίες ως ένα έργο.","roleCaptain":"Κυβερνήτης — ηγείται ενός έργου.","roleExecutor":"Εκτελεστής — εργάζεται και αναφέρει την πρόοδο.","roleDirector":"Διευθυντής — ενορχηστρώνει όλα τα έργα.","toolsTitle":"Εργαλεία","adminTitle":"Διαχείριση έργου","captainTitle":"Κυβερνήτης / Διευθυντής","executorTitle":"Εκτελεστής","directorTitle":"Διευθυντής","howTitle":"Πώς να χρησιμοποιήσετε","how1":"Εκτελέστε το captain_project_create για να γίνετε Κυβερνήτης.","how2":"Προσθέστε Εκτελεστές με το captain_project_update.","how3":"Αναθέστε εργασία με το captain_delegate — επαναχρησιμοποιεί ή δημιουργεί συνεδρίες.","loopTitle":"Αποφυγή βρόχων","loop":"Επαναλαμβανόμενες ίδιες κλήσεις εργαλείων ή απαντήσεις προκαλούν αλλαγή προσέγγισης· μετά από μερικές παρεμβάσεις η συνεδρία διακόπτεται. Τα χρονικά όρια και τα όρια προσπαθειών ισχύουν ανά ρόλο."},"he":{"title":"קפטן הסשנים","intro":"תאם כמה סשנים כפרויקט אחד.","roleCaptain":"קפטן — מוביל פרויקט.","roleExecutor":"מבצע — עובד ומדווח על ההתקדמות.","roleDirector":"מנהל — מתזמר את כל הפרויקטים.","toolsTitle":"כלים","adminTitle":"ניהול פרויקט","captainTitle":"קפטן / מנהל","executorTitle":"מבצע","directorTitle":"מנהל","howTitle":"איך להשתמש","how1":"הפעל captain_project_create כדי להפוך לקפטן.","how2":"הוסף מבצעים עם captain_project_update.","how3":"הקצה עבודה עם captain_delegate — משתמש מחדש או יוצר סשנים.","loopTitle":"מניעת לולאות","loop":"קריאות כלי או תשובות זהות חוזרות מעוררות שינוי גישה; לאחר כמה התערבויות הסשן נעצר. תקציבי זמן ומגבלות ניסיונות חלים לפי תפקיד."},"sv":{"title":"Sessionskapten","intro":"Samordna flera sessioner som ett projekt.","roleCaptain":"Kapten — leder ett projekt.","roleExecutor":"Utförare — arbetar och rapporterar framsteg.","roleDirector":"Direktör — orkestrerar alla projekt.","toolsTitle":"Verktyg","adminTitle":"Projekthantering","captainTitle":"Kapten / Direktör","executorTitle":"Utförare","directorTitle":"Direktör","howTitle":"Så använder du","how1":"Kör captain_project_create för att bli Kapten.","how2":"Lägg till Utförare med captain_project_update.","how3":"Tilldela arbete med captain_delegate — återanvänder eller skapar sessioner.","loopTitle":"Loopskydd","loop":"Upprepade identiska verktygsanrop eller svar utlöser ett byte av tillvägagångssätt; efter flera ingrepp avbryts sessionen. Tidsbudgetar och försöksgränser gäller per roll."},"nb":{"title":"Øktkaptein","intro":"Samordne flere økter som ett prosjekt.","roleCaptain":"Kaptein — leder et prosjekt.","roleExecutor":"Utfører — jobber og rapporterer fremdrift.","roleDirector":"Direktør — orkestrerer alle prosjekter.","toolsTitle":"Verktøy","adminTitle":"Prosjektstyring","captainTitle":"Kaptein / Direktør","executorTitle":"Utfører","directorTitle":"Direktør","howTitle":"Slik bruker du","how1":"Kjør captain_project_create for å bli Kaptein.","how2":"Legg til Utførere med captain_project_update.","how3":"Tildel arbeid med captain_delegate — gjenbruker eller oppretter økter.","loopTitle":"Løkkeunngåelse","loop":"Gjentatte identiske verktøykall eller svar utløser endring av tilnærming; etter flere inngrep avbrytes økten. Tidsbudsjetter og forsøksgrenser gjelder per rolle."},"da":{"title":"Sessionskaptajn","intro":"Koordinér flere sessioner som ét projekt.","roleCaptain":"Kaptajn — leder et projekt.","roleExecutor":"Udøver — arbejder og rapporterer fremskridt.","roleDirector":"Direktør — orkestrerer alle projekter.","toolsTitle":"Værktøjer","adminTitle":"Projektstyring","captainTitle":"Kaptajn / Direktør","executorTitle":"Udøver","directorTitle":"Direktør","howTitle":"Sådan bruges","how1":"Kør captain_project_create for at blive Kaptajn.","how2":"Tilføj Udøvere med captain_project_update.","how3":"Tildel arbejde med captain_delegate — genbruger eller opretter sessioner.","loopTitle":"Løkkeforebyggelse","loop":"Gentagne identiske værktøjskald eller svar udløser en ændring af tilgang; efter flere indgreb afbrydes sessionen. Tidsbudgetter og forsøgsgrænser gælder pr. rolle."},"fi":{"title":"Istuntokapteeni","intro":"Koordinoi useita istuntoja yhdeksi projektiksi.","roleCaptain":"Kapteeni — johtaa projektia.","roleExecutor":"Suorittaja — työskentelee ja raportoi edistymisestä.","roleDirector":"Johtaja — orkestroi kaikki projektit.","toolsTitle":"Työkalut","adminTitle":"Projektinhallinta","captainTitle":"Kapteeni / Johtaja","executorTitle":"Suorittaja","directorTitle":"Johtaja","howTitle":"Käyttö","how1":"Suorita captain_project_create tullaksesi Kapteeniksi.","how2":"Lisää Suorittajia captain_project_update-komennolla.","how3":"Anna töitä captain_delegate-komennolla — käyttää uudelleen tai luo istuntoja.","loopTitle":"Silmukan esto","loop":"Toistuvat samat työkalukutsut tai vastaukset käynnistävät lähestymistavan muutoksen; useiden toimenpiteiden jälkeen istunto keskeytetään. Aikabudjetit ja yritysrajat koskevat roolia."}};
    const STYLE = `
.sc-root { display:flex; flex-direction:column; gap:14px; max-width:760px; color:var(--dsw-alias-label-primary); }
.sc-h1 { margin:0; font-size:18px; font-weight:600; }
.sc-intro { margin:0; font-size:13px; line-height:20px; color:var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.sc-h2 { margin:0; font-size:15px; line-height:22px; font-weight:600; }
.sc-h3 { margin:0; font-size:13px; line-height:20px; font-weight:600; color:var(--dsw-alias-label-secondary); }
.sc-list { margin:0; padding-left:20px; font-size:13px; line-height:20px; color:var(--dsw-alias-label-secondary); }
.sc-p { margin:0; font-size:13px; line-height:20px; color:var(--dsw-alias-label-secondary); }
.sc-code { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12px; color:var(--dsw-alias-label-primary); }
.sc-block { display:flex; flex-direction:column; gap:10px; }
.sc-row { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:8px 0; border-bottom:0.5px solid var(--dsw-alias-border-l2); }
.sc-row:last-child { border-bottom:none; }
.sc-row-left { display:flex; flex-direction:column; gap:2px; min-width:0; }
.sc-row-label { font-size:13px; line-height:20px; color:var(--dsw-alias-label-primary); }
.sc-row-hint { font-size:12px; line-height:16px; color:var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.sc-input { box-sizing:border-box; width:112px; padding:4px 8px; font:inherit; font-size:13px; line-height:20px; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l2); border-radius:6px; }
.sc-input:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.sc-select { width:auto; min-width:210px; }
.sc-pre { margin:0; padding:10px 12px; background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l2); border-radius:8px; font-size:12px; line-height:18px; white-space:pre-wrap; word-break:break-word; max-height:280px; overflow:auto; color:var(--dsw-alias-label-primary); }
.sc-check { width:16px; height:16px; margin:0; accent-color:var(--dsw-alias-brand-primary); cursor:pointer; }
.sc-btn, .sc-btn-primary { display:inline-flex; align-items:center; justify-content:center; gap:6px; height:32px; padding:0 14px 1px; box-sizing:border-box; font:inherit; font-size:13px; font-weight:500; line-height:1; text-align:center; border-radius:8px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); cursor:pointer; }
.sc-btn:hover, .sc-btn-primary:hover { background:var(--dsw-alias-bg-layer-1); }
.sc-btn:active, .sc-btn-primary:active { filter:brightness(0.96); }
.sc-btn:focus-visible, .sc-btn-primary:focus-visible { outline:2px solid var(--dsw-alias-label-secondary); outline-offset:2px; }
.sc-btn:disabled { opacity:.55; cursor:default; }
.sc-btn-icon { padding:4px 8px; font-size:15px; line-height:1; background:transparent; border-color:transparent; color:var(--dsw-alias-label-secondary); border-radius:8px; border-width:1px; border-style:solid; }
.sc-btn-icon:hover { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.sc-menu-item { display:flex; align-items:center; gap:8px; width:100%; padding:6px 8px; border:0; background:transparent; color:inherit; font:inherit; font-size:13px; text-align:left; border-radius:6px; cursor:pointer; }
.sc-menu-item:hover { background:var(--dsw-alias-bg-layer-2); }
.sc-menu-icon { display:inline-flex; align-items:center; justify-content:center; width:16px; color:var(--dsw-alias-label-secondary); }
.sc-menu { display:flex; flex-direction:column; gap:2px; margin:4px 0 0; }
.sc-progress-chip { display:inline-flex; align-items:center; height:24px; padding:0 8px; border-radius:6px; font-size:12px; line-height:1; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l2); white-space:nowrap; }
.sc-progress-project { display:flex; flex-direction:column; gap:4px; padding:6px 0; border-bottom:0.5px solid var(--dsw-alias-border-l2); }
.sc-progress-project-name { font-size:13px; font-weight:600; color:var(--dsw-alias-label-primary); }
.sc-row-progress { display:inline-flex; align-items:center; gap:4px; margin-right:4px; }
.sc-row-progress-bar { display:inline-block; width:36px; height:4px; border-radius:2px; background:var(--dsw-alias-bg-layer-2); overflow:hidden; }
.sc-row-progress-fill { display:block; height:100%; border-radius:2px; transition:width .3s; }
.sc-row-progress-text { font-size:10px; line-height:1; }
.sc-row-progress-eta { font-size:10px; line-height:1; color:var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.sc-row-progress-dot { width:8px; height:8px; border-radius:50%; background:var(--dsw-alias-state-warn-primary); animation: sc-row-pulse 1.2s ease-in-out infinite; }
@keyframes sc-row-pulse { 0%,100% { opacity:.45; } 50% { opacity:1; } }
.sc-dropdown { min-width:240px; max-width:280px; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l2); border-radius:10px; box-shadow:0 12px 32px rgba(0,0,0,0.35); padding:10px 10px 12px; }
.sc-actions { display:flex; align-items:center; gap:10px; }
.sc-notice { margin:0; font-size:12px; color:var(--dsw-alias-state-success-primary); }
.sc-error { margin:0; font-size:12px; color:var(--dsw-alias-state-error-primary); }
.sc-fade { margin:0; font-size:13px; color:var(--dsw-alias-label-secondary); }
.sc-overlay { position:fixed; inset:0; z-index:10000; display:flex; align-items:center; justify-content:center; padding:24px; background:rgba(0,0,0,0.5); }
.sc-modal { box-sizing:border-box; width:min(380px,92vw); max-height:82vh; overflow:auto; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l2); border-radius:10px; box-shadow:0 12px 40px rgba(0,0,0,0.35); }
.sc-modal-head { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px 20px; border-bottom:0.5px solid var(--dsw-alias-border-l2); }
.sc-modal-body { padding:16px 20px 20px; }
.sc-link { color:var(--dsw-alias-brand-primary); text-decoration:none; font-size:13px; }
.sc-link:hover { text-decoration:underline; }
`;
    const EXTRA = {
      ru: {
        rolesTitle: 'Роли', settingsTitle: 'Настройки', saveLabel: 'Сохранить настройки', loadingLabel: 'Загрузка…',
        roleDirector: 'Адмирал — командует всеми проектами и капитанами.', directorTitle: 'Адмирал',
        roleAdviser: 'Советник — сверяет направление и хранит память.', adviserTitle: 'Советник',
        admiral: 'Адмирал', captain: 'Капитан', sailor: 'Матрос',
        general: 'Генерал', officer: 'Офицер', private: 'Рядовой',
        corpDirector: 'Директор', manager: 'Руководитель', employee: 'Сотрудник',
        papa: 'Папа', mama: 'Мама', child: 'Ребёнок',
        themeMaritime: 'Морская', themeMilitary: 'Армейская', themeCorporate: 'Корпоративная', themeFamily: 'Семейная',
        cfg_hierarchyTheme: 'Тема иерархии',
        roleTopDesc: 'командует всеми проектами', roleMidDesc: 'ведёт проект', roleBottomDesc: 'выполняет задачи и докладывает',
        cfg_language: 'Язык',
        shareTitle: 'Поделиться',
        shareHint: 'Скопируйте промпт и отправьте в другой harness, чтобы он установил этот плагин.',
        sharePrompt: 'Установи плагин DeepSeek Harness «Session captain» (dsh-session-captain-seologia). Репозиторий: https://github.com/vsduh/dsh-session-captain-seologia. Шаги: 1) git clone https://github.com/vsduh/dsh-session-captain-seologia.git; 2) в DeepSeek Harness открой Plugins → Add plugin → local directory и выбери папку; 3) перезапусти Harness, если плагин не активировался. Автор: Viacheslav D · www.SEOlogia.pro',
        copy: 'Копировать',
        copied: 'Скопировано',
        notInProject: 'Не в проекте',
        cfg_familyChild: 'Ребёнок', childRandom: 'Случайно', childBoy: 'Мальчик', childGirl: 'Девочка',
        setAdmiral: 'Назначить Адмиралом', clearAdmiral: 'Снять Адмирала',
        admiralSet: 'Эта сессия теперь Адмирал.', admiralCleared: 'Адмирал снят.',
        unavailableLabel: 'Настройки управляются инструментом captain_config. ',
        savedLabel: 'Сохранено. Плагин перезагрузится, чтобы применить настройки.',
        howLead: 'Всё делается через обычный чат — вы пишете агенту, что нужно, а техническую часть он делает сам.',
        how1: '«Сделай эту сессию капитаном проекта» — она возглавит уже существующий проект.',
        how2: '«Добавь в проект сессии …» — так подключаются исполнители.',
        how3: '«Передай задачу …» — агент найдёт подходящую сессию или создаст новую.',
        how4: 'Нужен новый проект? Скажи: «Создай проект …».',
        roleTitle: 'Роль',
        makeCaptain: 'Сделать эту сессию «Капитаном»',
        captainWarn: 'В проекте только один капитан. Если ранее был назначен другой капитан, он станет исполнителем.',
        captainAsk: 'Всё равно сделать эту сессию капитаном?',
        yesCaptain: 'Да, сделать капитаном',
        cancel: 'Отмена',
        captainDone: 'Готово: эта сессия теперь капитан проекта',
        addToProject: 'Добавить в проект', removeFromProject: 'Убрать из проекта',
        addedToProject: 'Добавлено в проект', removedFromProject: 'Убрано из проекта',
        cfg_captainAttemptBudgetMinutes: 'Минут на попытку (капитан)',
        cfg_executorAttemptBudgetMinutes: 'Минут на попытку (исполнитель)',
        cfg_captainSessionBudgetMinutes: 'Минут на сессию (капитан)',
        cfg_executorSessionBudgetMinutes: 'Минут на сессию (исполнитель)',
        cfg_avoidLooping: 'Избегать зацикливания',
        cfg_loopThreshold: 'Порог зацикливания',
        cfg_maxApproachChanges: 'Макс. смен подхода',
        cfg_maxAttempts: 'Макс. попыток',
        cfg_realtimePush: 'Живой обмен (толчок лидеру)', cfg_realtimePushThrottleSec: 'Интервал толчков (сек)',
        progressWorking: 'Работает', progressIdle: 'Ждёт', progressAttempts: 'попыток',
        progressBoardTitle: 'Прогресс проектов',
      },
      en: {
        rolesTitle: 'Roles', settingsTitle: 'Settings', saveLabel: 'Save settings', loadingLabel: 'Loading…',
        roleDirector: 'Admiral — commands all projects and captains.', directorTitle: 'Admiral',
        roleAdviser: 'Adviser — checks direction and keeps the memory.', adviserTitle: 'Adviser',
        admiral: 'Admiral', captain: 'Captain', sailor: 'Sailor',
        general: 'General', officer: 'Officer', private: 'Private',
        corpDirector: 'Director', manager: 'Manager', employee: 'Employee',
        papa: 'Papa', mama: 'Mama', child: 'Child',
        themeMaritime: 'Maritime', themeMilitary: 'Military', themeCorporate: 'Corporate', themeFamily: 'Family',
        cfg_hierarchyTheme: 'Hierarchy theme',
        roleTopDesc: 'commands all projects', roleMidDesc: 'leads a project', roleBottomDesc: 'works on tasks and reports',
        cfg_language: 'Language',
        shareTitle: 'Share',
        shareHint: 'Copy this prompt and send it to another harness to install this plugin.',
        sharePrompt: 'Install the DeepSeek Harness plugin "Session captain" (dsh-session-captain-seologia). Repository: https://github.com/vsduh/dsh-session-captain-seologia. Steps: 1) git clone https://github.com/vsduh/dsh-session-captain-seologia.git; 2) in DeepSeek Harness open Plugins → Add plugin → local directory and select the folder; 3) restart Harness if the plugin did not activate. Author: Viacheslav D · www.SEOlogia.pro',
        copy: 'Copy',
        copied: 'Copied',
        notInProject: 'Not in a project',
        cfg_familyChild: 'Child', childRandom: 'Random', childBoy: 'Boy', childGirl: 'Girl',
        setAdmiral: 'Make this session the Admiral', clearAdmiral: 'Clear the Admiral',
        admiralSet: 'This session is now the Admiral.', admiralCleared: 'The Admiral designation was cleared.',
        unavailableLabel: 'Settings are managed by the captain_config tool. ',
        savedLabel: 'Saved. The plugin reloads to apply the new settings.',
        howLead: 'Everything happens in the normal chat — you tell the agent what you need, and it handles the technical part.',
        how1: '“Make this session the captain of the project” — it leads the existing project.',
        how2: '“Add sessions … to the project” — they become executors.',
        how3: '“Assign task …” — the agent finds a matching session or creates a new one.',
        how4: 'Need a new project? Say “Create project …”.',
        roleTitle: 'Role',
        makeCaptain: 'Make this session the Captain',
        captainWarn: 'A project has only one Captain. If another Captain was assigned before, that session becomes an Executor.',
        captainAsk: 'Make this session the Captain anyway?',
        yesCaptain: 'Yes, make it the Captain',
        cancel: 'Cancel',
        captainDone: 'Done: this session is now the project Captain',
        addToProject: 'Add to project', removeFromProject: 'Remove from project',
        addedToProject: 'Added to the project', removedFromProject: 'Removed from the project',
        cfg_captainAttemptBudgetMinutes: 'Captain attempt minutes',
        cfg_executorAttemptBudgetMinutes: 'Executor attempt minutes',
        cfg_captainSessionBudgetMinutes: 'Captain session minutes',
        cfg_executorSessionBudgetMinutes: 'Executor session minutes',
        cfg_avoidLooping: 'Avoid looping',
        cfg_loopThreshold: 'Loop threshold',
        cfg_maxApproachChanges: 'Max approach changes',
        cfg_maxAttempts: 'Max attempts',
        cfg_realtimePush: 'Realtime push', cfg_realtimePushThrottleSec: 'Push throttle (seconds)',
        progressWorking: 'Working', progressIdle: 'Waiting', progressAttempts: 'attempts',
        progressBoardTitle: 'Project progress',
      },
      ja: {
        rolesTitle: '役割', settingsTitle: '設定', saveLabel: '設定を保存', loadingLabel: '読み込み中…',
        unavailableLabel: '設定は captain_config ツールで管理されます。 ',
        savedLabel: '保存しました。プラグインは設定を適用するために再読み込みされます。',
        howLead: 'すべて通常のチャットで行われます — 必要なことをエージェントに伝えれば、技術的な部分はエージェントが処理します。',
        how1: '「このセッションをプロジェクトのキャプテンにして」 — 既存のプロジェクトを率います。',
        how2: '「プロジェクトにセッションを追加して…」 — 実行委員として接続されます。',
        how3: '「タスクを割り当てて…」 — エージェントが適切なセッションを見つけるか新規作成します。',
        how4: '新しいプロジェクトが必要ですか？「プロジェクトを作成して…」と言ってください。',
        roleTitle: '役割',
        makeCaptain: 'このセッションを「キャプテン」にする',
        captainWarn: 'プロジェクトのキャプテンは 1 人だけです。以前に別のキャプテンが割り当てられていた場合、そのセッションは実行者になります。',
        captainAsk: 'それでもこのセッションをキャプテンにしますか？',
        yesCaptain: 'はい、キャプテンにする', cancel: 'キャンセル',
        captainDone: '完了：このセッションはプロジェクトのキャプテンになりました',
        addToProject: 'プロジェクトに追加', removeFromProject: 'プロジェクトから削除',
        addedToProject: 'プロジェクトに追加しました', removedFromProject: 'プロジェクトから削除しました',
        cfg_captainAttemptBudgetMinutes: 'キャプテンの試行時間（分）',
        cfg_executorAttemptBudgetMinutes: '実行委員の試行時間（分）',
        cfg_captainSessionBudgetMinutes: 'キャプテンのセッション時間（分）',
        cfg_executorSessionBudgetMinutes: '実行委員のセッション時間（分）',
        cfg_avoidLooping: 'ループを避ける',
        cfg_loopThreshold: 'ループしきい値',
        cfg_maxApproachChanges: '最大アプローチ変更回数',
        cfg_maxAttempts: '最大試行回数',
        cfg_realtimePush: 'リアルタイム通知', cfg_realtimePushThrottleSec: '通知間隔（秒）',
        progressWorking: '実行中', progressIdle: '待機中', progressAttempts: '回',
        progressBoardTitle: 'プロジェクト進捗',
        cfg_language: '言語', cfg_hierarchyTheme: '階層テーマ',
        roleDirector: 'アドミラル — すべてのプロジェクトとキャプテンを指揮します。', directorTitle: 'アドミラル',
        roleAdviser: 'アドバイザー — 方向性を確認し、記憶を保ちます。', adviserTitle: 'アドバイザー',
        admiral: 'アドミラル', captain: 'キャプテン', sailor: 'セーラー',
        general: '将軍', officer: '将校', private: '兵士',
        corpDirector: '取締役', manager: 'マネージャー', employee: '社員',
        papa: 'パパ', mama: 'ママ', child: '子供',
        themeMaritime: '海事', themeMilitary: '軍隊', themeCorporate: '企業', themeFamily: '家族',
        roleTopDesc: 'すべてのプロジェクトを指揮', roleMidDesc: 'プロジェクトを率いる', roleBottomDesc: 'タスクを実行し報告',
        shareTitle: '共有',
        shareHint: 'このプロンプトをコピーして別のハーネスに送信すると、プラグインをインストールできます。',
        sharePrompt: 'DeepSeek Harness プラグイン「Session captain」(dsh-session-captain-seologia) をインストールしてください。リポジトリ: https://github.com/vsduh/dsh-session-captain-seologia。手順: 1) git clone https://github.com/vsduh/dsh-session-captain-seologia.git、2) DeepSeek Harness で Plugins → Add plugin → local directory を開きフォルダを選択、3) 有効化されない場合は Harness を再起動。作者: Viacheslav D · www.SEOlogia.pro',
        copy: 'コピー', copied: 'コピーしました',
        notInProject: 'プロジェクト外',
        cfg_familyChild: '子供', childRandom: 'ランダム', childBoy: '男の子', childGirl: '女の子',
        setAdmiral: 'このセッションをアドミラルにする', clearAdmiral: 'アドミラルを解除',
        admiralSet: 'このセッションはアドミラルになりました。', admiralCleared: 'アドミラルの指定を解除しました。',
      },
    };
    const MERGED = {};
    for (const k of Object.keys(DICTS)) MERGED[k] = { ...DICTS[k], ...(EXTRA[k] || {}) };
    function tr(t, key, fallback) { if (!key) return fallback; const v = t(key); return (v && v !== key) ? v : fallback; }
    const THEME_KEYS = {
      maritime: { top: 'admiral', mid: 'captain', bottom: 'sailor' },
      military: { top: 'general', mid: 'officer', bottom: 'private' },
      corporate: { top: 'corpDirector', mid: 'manager', bottom: 'employee' },
      family: { top: 'papa', mid: 'mama', bottom: 'child' },
    };
    function fmtDuration(ms) {
      const min = Math.round(ms / 60000)
      if (min < 60) return min + 'м'
      const h = Math.floor(min / 60), m = min % 60
      if (h < 24) return h + 'ч' + (m ? ' ' + m + 'м' : '')
      return Math.floor(h / 24) + 'д'
    }
    function roleLabels(t, theme) {
      const keys = THEME_KEYS[theme] || THEME_KEYS.maritime;
      return { top: tr(t, keys.top, keys.top), mid: tr(t, keys.mid, keys.mid), bottom: tr(t, keys.bottom, keys.bottom) };
    }
    function roleNameOf(t, theme, role) {
      const L = roleLabels(t, theme);
      if (role === 'admiral') return L.top;
      if (role === 'captain') return L.mid;
      if (role === 'executor') return L.bottom;
      if (role === 'adviser') return tr(t, 'adviserTitle', 'Adviser');
      return tr(t, 'notInProject', 'Not in a project');
    }
    const ICON_PATHS = {
      maritime: 'M17 15l1.55 1.55c-.96 1.69-3.33 3.04-5.55 3.37V11h3V9h-3V7.82C14.16 7.4 15 6.3 15 5c0-1.65-1.35-3-3-3S9 3.35 9 5c0 1.3.84 2.4 2 2.82V9H8v2h3v8.92c-2.22-.33-4.59-1.68-5.55-3.37L7 15l-4-3v3c0 2.9 2.09 5.06 5.55 5.63C9.53 20.86 11 22 12 22s2.47-1.14 3.45-1.37C18.91 20.06 21 17.9 21 15v-3l-4 3z',
      military: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z',
      corporate: 'M20 7h-4V5l-2-2h-4L8 5v2H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V9c0-1.11-.89-2-2-2zm-6 0h-4V5h4v2z',
      family: 'M16 4c0-1.11.89-2 2-2s2 .89 2 2-.89 2-2 2-2-.89-2-2zm4 18v-6h2.5l-2.54-7.63A2.01 2.01 0 0 0 18.06 7h-.12a2 2 0 0 0-1.9 1.37l-.86 2.58c1.08.6 1.82 1.73 1.82 3.05v8h3zm-7.5-10.5c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5S11 9.17 11 10s.67 1.5 1.5 1.5zM5.5 6c1.11 0 2-.89 2-2s-.89-2-2-2-2 .89-2 2 .89 2 2 2zm2 16v-7H9V9c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v6h1.5v7h4zm6.5 0v-4h1v-4c0-.83-.67-1.5-1.5-1.5h-2c-.83 0-1.5.67-1.5 1.5v4h1v4h3z',
    };
    function ThemeIcon(props) {
      const d = ICON_PATHS[props.theme] || ICON_PATHS.maritime;
      const size = props.size || 18;
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true', style: { display: 'block' } }, h('path', { d }));
    }
    const CHANGED_EVENT = 'session-captain:changed';
    let CFG_CACHE = null, CFG_AT = 0, STATE_CACHE = null, STATE_AT = 0;
    async function fetchConfigShared(force) {
      const now = Date.now();
      if (!force && CFG_CACHE && now - CFG_AT < 30000) return { ok: true, settings: CFG_CACHE };
      try {
        const d = await (await fetch('/session-captain/config', { signal: AbortSignal.timeout(10000) })).json();
        if (d && d.ok && d.settings) { CFG_CACHE = d.settings; CFG_AT = now; }
        return d;
      } catch (e) { return null; }
    }
    async function fetchStateShared(force) {
      const now = Date.now();
      if (!force && STATE_CACHE && now - STATE_AT < 30000) return STATE_CACHE;
      try {
        const d = await (await fetch('/session-captain/state', { signal: AbortSignal.timeout(10000) })).json();
        if (d && d.ok) { STATE_CACHE = d; STATE_AT = now; }
        return d;
      } catch (e) { return null; }
    }
    function usePluginSettings() {
      const [s, setS] = React.useState({ language: 'auto', theme: 'maritime', familyChild: 'random' });
      React.useEffect(() => {
        let alive = true;
        function apply(d) {
          if (!alive || !d || !d.ok || !d.settings) return;
          setS({ language: d.settings.language || 'auto', theme: d.settings.hierarchyTheme || 'maritime', familyChild: d.settings.familyChild || 'random' });
        }
        fetchConfigShared(true).then(apply).catch(() => {});
        const onChange = () => {
          function attempt(n) {
            fetchConfigShared(true).then(d => {
              if (d && d.ok && d.settings) apply(d);
              else if (n < 3 && alive) setTimeout(() => attempt(n + 1), 500);
            }).catch(() => { if (n < 3 && alive) setTimeout(() => attempt(n + 1), 500); });
          }
          attempt(0);
        };
        if (typeof window !== 'undefined') window.addEventListener(CHANGED_EVENT, onChange);
        return () => { alive = false; if (typeof window !== 'undefined') window.removeEventListener(CHANGED_EVENT, onChange); };
      }, []);
      return s;
    }
    function pickT(t, language) {
      if (!language || language === 'auto') return t;
      return (key) => {
        if (!key) return key;
        const d = MERGED[language] || MERGED.en || {};
        if (d[key] !== undefined) return d[key];
        const en = MERGED.en || {};
        return en[key] !== undefined ? en[key] : key;
      };
    }
    const ICONS = {
      star: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
      anchor: 'M17 15l1.55 1.55c-.96 1.69-3.33 3.04-5.55 3.37V11h3V9h-3V7.82C14.16 7.4 15 6.3 15 5c0-1.65-1.35-3-3-3S9 3.35 9 5c0 1.3.84 2.4 2 2.82V9H8v2h3v8.92c-2.22-.33-4.59-1.68-5.55-3.37L7 15l-4-3v3c0 2.9 2.09 5.06 5.55 5.63C9.53 20.86 11 22 12 22s2.47-1.14 3.45-1.37C18.91 20.06 21 17.9 21 15v-3l-4 3z',
      shield: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z M10.8 6h2.4v4.2h4.2v2.4h-4.2v4.2h-2.4v-4.2H6.6v-2.4h4.2z',
      briefcase: 'M20 7h-4V5l-2-2h-4L8 5v2H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V9c0-1.11-.89-2-2-2zm-6 0h-4V5h4v2z',
      building: 'M12 7V3H2v18h20V7H12zM6 19H4v-2h2v2zm0-4H4v-2h2v2zm0-4H4V9h2v2zm0-4H4V5h2v2zm4 12H8v-2h2v2zm0-4H8v-2h2v2zm0-4H8V9h2v2zm0-4H8V5h2v2zm10 12h-8v-2h2v-2h-2v-2h2v-2h-2V9h8v10zm-2-8h-2v2h2v-2zm0 4h-2v2h2v-2z',
      family: 'M16 4c0-1.11.89-2 2-2s2 .89 2 2-.89 2-2 2-2-.89-2-2zm4 18v-6h2.5l-2.54-7.63A2.01 2.01 0 0 0 18.06 7h-.12a2 2 0 0 0-1.9 1.37l-.86 2.58c1.08.6 1.82 1.73 1.82 3.05v8h3zm-7.5-10.5c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5S11 9.17 11 10s.67 1.5 1.5 1.5zM5.5 6c1.11 0 2-.89 2-2s-.89-2-2-2-2 .89-2 2 .89 2 2 2zm2 16v-7H9V9c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v6h1.5v7h4zm6.5 0v-4h1v-4c0-.83-.67-1.5-1.5-1.5h-2c-.83 0-1.5.67-1.5 1.5v4h1v4h3z',
      person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
      face: 'M9 11.75c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zm6 0c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8 0-.29.02-.58.05-.86 2.36-1.05 4.23-2.98 5.21-5.37C11.07 8.33 14.05 10 17.42 10c.78 0 1.53-.09 2.25-.26.21.71.33 1.47.33 2.26 0 4.41-3.59 8-8 8z',
      link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
      sailing: 'M11 13.5V2L3 13.5h8zm2 0H21L13 2v11.5zM2 15h20l-2 2H4l-2-2z',
      local_police: 'M12 1L3 5v6c0 5.55 3.84 10.73 9 12 5.16-1.27 9-6.45 9-12V5l-9-4zm0 4.5c1.38 0 2.5 1.12 2.5 2.5S13.38 10.5 12 10.5 9.5 9.38 9.5 8 10.62 5.5 12 5.5zm0 12.5c-1.67 0-3.14-.85-4-2.15.02-1.32 2.67-2.35 4-2.35 1.33 0 3.98 1.03 4 2.35-.86 1.3-2.33 2.15-4 2.15z',
      badge: 'M20 7h-5V4c0-1.1-.9-2-2-2h-2c-1.1 0-2 .9-2 2v3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2zm-9-3h2v5h-2V4zm9 11h-4v4h-2v-4H9v-2h4v-4h2v4h4v2z',
      adviser: 'M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7zm2.85 11.1l-.85.6V16h-4v-2.3l-.85-.6C7.8 12.16 7 10.63 7 9c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.63-.8 3.16-2.15 4.1z',
    };
    const SYMBOL_ICONS = {
      man: { d: 'M400-80v-280h-80v-240q0-33 23.5-56.5T400-680h160q33 0 56.5 23.5T640-600v240h-80v280H400Zm80-640q-33 0-56.5-23.5T400-800q0-33 23.5-56.5T480-880q33 0 56.5 23.5T560-800q0 33-23.5 56.5T480-720Z', vb: '0 -960 960 960' },
      woman: { d: 'M400-80v-240H280l122-308q10-24 31-38t47-14q26 0 47 14t31 38l122 308H560v240H400Zm80-640q-33 0-56.5-23.5T400-800q0-33 23.5-56.5T480-880q33 0 56.5 23.5T560-800q0 33-23.5 56.5T480-720Z', vb: '0 -960 960 960' },
      boy: { d: 'M480-660q-29 0-49.5-20.5T410-730q0-29 20.5-49.5T480-800q29 0 49.5 20.5T550-730q0 29-20.5 49.5T480-660Zm-80 500v-200h-40v-180q0-33 23.5-56.5T440-620h80q33 0 56.5 23.5T600-540v180h-40v200H400Z', vb: '0 -960 960 960' },
      girl: { d: 'M480-660q-29 0-49.5-20.5T410-730q0-29 20.5-49.5T480-800q29 0 49.5 20.5T550-730q0 29-20.5 49.5T480-660Zm-80 500v-160h-80l95-255q8-20 25.5-32.5T480-620q22 0 39.5 12.5T545-575l95 255h-80v160H400Z', vb: '0 -960 960 960' },
    };
    const THEME_ROLE_ICONS = {
      maritime: { admiral: 'star', captain: 'anchor', executor: 'person' },
      military: { admiral: 'star', captain: 'shield', executor: 'person' },
      corporate: { admiral: 'building', captain: 'briefcase', executor: 'person' },
      family: { admiral: 'man', captain: 'woman', executor: 'boy' },
    };
    function RoleIcon(props) {
      const role = props.role;
      const theme = props.theme || 'maritime';
      let key;
      if (role === 'none') key = 'link';
      else if (role === 'adviser') key = 'adviser';
      else if (theme === 'family' && role === 'executor') key = (props.child === 'girl') ? 'girl' : 'boy';
      else key = ((THEME_ROLE_ICONS[theme] || THEME_ROLE_ICONS.maritime)[role] || 'person');
      const sym = SYMBOL_ICONS[key];
      const d = sym ? sym.d : (ICONS[key] || ICONS.person);
      const vb = sym ? sym.vb : '0 0 24 24';
      const color = role === 'adviser' ? 'var(--dsw-alias-state-warn-primary)' : role === 'admiral' || role === 'captain' ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-secondary)';
      const size = props.size || 18;
      return h('svg', { viewBox: vb, width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true', style: { display: 'block', color } }, h('path', { d, fillRule: 'evenodd' }));
    }
    function useRole(sessionId) {
      const [role, setRole] = React.useState('none');
      React.useEffect(() => {
        let alive = true;
        function apply(d) {
          if (!alive || !d || !d.ok) return;
          let next = 'none';
          if (d.director && d.director === sessionId) next = 'admiral';
          else if ((d.advisers || []).some(a => a.sessionId === sessionId)) next = 'adviser';
          else if ((d.projects || []).some(p => p.captainSessionId === sessionId)) next = 'captain';
          else if ((d.projects || []).some(p => (p.memberSessionIds || []).includes(sessionId))) next = 'executor';
          setRole(next);
        }
        fetchStateShared(false).then(apply).catch(() => {});
        const onChange = () => { fetchStateShared(true).then(apply).catch(() => {}); };
        if (typeof window !== 'undefined') window.addEventListener(CHANGED_EVENT, onChange);
        return () => { alive = false; if (typeof window !== 'undefined') window.removeEventListener(CHANGED_EVENT, onChange); };
      }, [sessionId]);
      return role;
    }
    function childOf(sessionId, pref) {
      if (pref === 'boy' || pref === 'girl') return pref;
      let h = 0;
      const s = String(sessionId || '');
      for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
      return (h % 2 === 0) ? 'girl' : 'boy';
    }
    function SessionRowIcon(props) {
      const s = usePluginSettings();
      const role = useRole(props.sessionId);
      if (role === 'none') return null;
      const t = pickT(props.t, s.language);
      const L = roleLabels(t, s.theme);
      const roleName = roleNameOf(t, s.theme, role);
      const child = childOf(props.sessionId, s.familyChild);
      return h('span', { className: 'sc-row-role', title: roleName, 'aria-label': roleName, style: { display: 'inline-flex', alignItems: 'center', marginRight: 2, opacity: role === 'executor' ? 0.85 : 1 } }, h(RoleIcon, { role, theme: s.theme, child, size: 14 }));
    }
    function SessionMenuRole(props) {
      const s = usePluginSettings();
      const t = pickT(props.t, s.language);
      const role = useRole(props.sessionId);
      const child = childOf(props.sessionId, s.familyChild);
      const L = roleLabels(t, s.theme);
      const roleName = roleNameOf(t, s.theme, role);
      const [open, setOpen] = React.useState(false);
      const [pos, setPos] = React.useState({ left: 0, top: 0 });
      const ref = React.useRef(null);
      const timer = React.useRef(null);
      function openPanel() {
        if (timer.current) { clearTimeout(timer.current); timer.current = null; }
        if (open || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        const width = 260;
        setPos({ left: Math.min(r.right + 4, Math.max(8, window.innerWidth - width - 8)), top: Math.min(Math.max(8, r.top), Math.max(8, window.innerHeight - 280)) });
        setOpen(true);
      }
      function scheduleClose() {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { timer.current = null; setOpen(false); }, 180);
      }
      React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
      const panel = open
        ? h('div', { className: 'sc-dropdown', style: { position: 'fixed', left: pos.left, top: pos.top, zIndex: 10001 }, onMouseEnter: openPanel, onMouseLeave: scheduleClose },
            h(CaptainPanel, { t, sessionId: props.sessionId, role, theme: s.theme, child, compact: true }))
        : null;
      const mounted = panel && createPortal && typeof document !== 'undefined' ? createPortal(panel, document.body) : panel;
      return h('span', null,
        h('button', { ref, role: 'menuitem', type: 'button', className: 'sc-menu-item', 'aria-haspopup': 'true', 'aria-expanded': open ? 'true' : 'false', onMouseEnter: openPanel, onMouseLeave: scheduleClose, onClick: openPanel },
          h('span', { className: 'sc-menu-icon' }, h(RoleIcon, { role, theme: s.theme, child, size: 14 })),
          h('span', { style: { flex: 1, textAlign: 'left' } }, tr(t, 'roleTitle', 'Role') + ': ' + roleName),
          h('span', { className: 'sc-menu-icon' }, '›')),
        mounted);
    }
    function toolRow(name) { return h('li', { key: name, className: 'sc-code' }, name); }
    const LANGUAGE_NAMES = { auto: 'Auto', en: 'English', ru: 'Русский', fr: 'Français', de: 'Deutsch', es: 'Español', pt: 'Português', it: 'Italiano', zh: '中文', ja: '日本語', ko: '한국어', hi: 'हिन्दी', ar: 'العربية', bn: 'বাংলা', ur: 'اردو', tr: 'Türkçe', vi: 'Tiếng Việt', fa: 'فارسی', id: 'Indonesia', ms: 'Melayu', th: 'ไทย', sw: 'Kiswahili', nl: 'Nederlands', pl: 'Polski', uk: 'Українська', cs: 'Čeština', sk: 'Slovenčina', hu: 'Magyar', ro: 'Română', bg: 'Български', el: 'Ελληνικά', he: 'עברית', sv: 'Svenska', nb: 'Norsk', da: 'Dansk', fi: 'Suomi' };
    const LANG_OPTIONS = Object.keys(LANGUAGE_NAMES).map(code => ({ value: code, fallback: LANGUAGE_NAMES[code] }));
    const CONFIG_FIELDS = [
      { key: 'language', label: 'Language', kind: 'select', options: LANG_OPTIONS },
      { key: 'tokenStrategy', label: 'Token strategy', kind: 'select', options: [
        { value: 'economy', labelKey: 'tokEconomy', fallback: 'Token economy', noteKey: 'tokEconomyNote', note: 'Shorter budgets, realtime push off, tighter loop limits: fewer wasted tokens and no idle ping-pong.' },
        { value: 'standard', labelKey: 'tokStandard', fallback: 'Standard', noteKey: 'tokStandardNote', note: 'Balanced budgets, realtime push on, normal loop detection.' },
        { value: 'deep', labelKey: 'tokDeep', fallback: 'Deep reflection', noteKey: 'tokDeepNote', note: 'Longer budgets and more room for analysis; costs more tokens.' },
      ] },
      { key: 'hierarchyTheme', label: 'Hierarchy theme', kind: 'select', options: [
        { value: 'maritime', labelKey: 'themeMaritime', fallback: 'Maritime' },
        { value: 'military', labelKey: 'themeMilitary', fallback: 'Military' },
        { value: 'corporate', labelKey: 'themeCorporate', fallback: 'Corporate' },
        { value: 'family', labelKey: 'themeFamily', fallback: 'Family' },
      ] },
      { key: 'familyChild', label: 'Family child', kind: 'select', options: [
        { value: 'random', labelKey: 'childRandom', fallback: 'Random' },
        { value: 'boy', labelKey: 'childBoy', fallback: 'Boy' },
        { value: 'girl', labelKey: 'childGirl', fallback: 'Girl' },
      ] },
      { key: 'captainAttemptBudgetMinutes', label: 'Captain attempt minutes', kind: 'number' },
      { key: 'executorAttemptBudgetMinutes', label: 'Executor attempt minutes', kind: 'number' },
      { key: 'captainSessionBudgetMinutes', label: 'Captain session minutes', kind: 'number' },
      { key: 'executorSessionBudgetMinutes', label: 'Executor session minutes', kind: 'number' },
      { key: 'avoidLooping', label: 'Avoid looping', kind: 'boolean' },
      { key: 'loopThreshold', label: 'Loop threshold', kind: 'number' },
      { key: 'maxApproachChanges', label: 'Max approach changes', kind: 'number' },
      { key: 'maxAttempts', label: 'Max attempts', kind: 'number' },
      { key: 'realtimePush', label: 'Realtime push', kind: 'select', options: [
        { value: 'selective', labelKey: 'pushSelective', fallback: 'Selective (skip when owner talks directly)' },
        { value: 'true', labelKey: 'pushTrue', fallback: 'Always' },
        { value: 'false', labelKey: 'pushFalse', fallback: 'Off' },
      ] },
      { key: 'realtimePushThrottleSec', label: 'Realtime push throttle (seconds)', kind: 'number' },
      { key: 'ownerDirectQuietMin', label: 'Тишина после прямого сообщения владельца (мин)', kind: 'number' },
      { key: 'maxEnabled', label: 'MAX-канал', kind: 'boolean' },
      { key: 'maxToken', label: 'Токен бота MAX', kind: 'secret' },
      { key: 'maxAllowedUsers', label: 'ID пользователей MAX (через запятую)', kind: 'text' },
      { key: 'maxSessionId', label: 'MAX: сессия-адресат (пусто = Адмирал)', kind: 'text' },
      { key: 'tgEnabled', label: 'Telegram-канал', kind: 'boolean' },
      { key: 'tgToken', label: 'Токен бота Telegram', kind: 'secret' },
      { key: 'tgAllowedUsers', label: 'ID пользователей Telegram (через запятую)', kind: 'text' },
      { key: 'tgSessionId', label: 'Telegram: сессия-адресат (пусто = Адмирал)', kind: 'text' },
      { key: 'channelAck', label: 'Подтверждение приёма с ETA', kind: 'boolean' },
    ];
    function ConfigForm(props) {
      const t = props.t;
      const [values, setValues] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [error, setError] = React.useState(null);
      const [notice, setNotice] = React.useState(null);
      React.useEffect(() => {
        let alive = true;
        fetch('/session-captain/config').then(r => r.json()).then(data => {
          if (!alive) return;
          if (data && data.ok && data.settings) { setValues(data.settings); setError(null); }
          else { setValues(null); setError((data && data.reason) || 'settings endpoint unavailable'); }
          setLoading(false);
        }).catch(err => { if (!alive) return; setValues(null); setError(String(err)); setLoading(false); });
        return () => { alive = false; };
      }, []);
      function setField(key, raw, kind) {
        setNotice(null);
        setValues(v => ({ ...(v || {}), [key]: kind === 'boolean' ? !!raw : raw }));
      }
      function buildPayload() {
        if (!values) return null;
        const payload = {};
        for (const f of CONFIG_FIELDS) {
          const v = values[f.key];
          if (f.kind === 'number') {
            const n = Number(v);
            if (!Number.isFinite(n) || n < 1) { setError(f.key + ' must be a positive number'); return null; }
            payload[f.key] = n;
          } else if (f.kind === 'boolean') {
            payload[f.key] = !!v;
          } else {
            payload[f.key] = String(v ?? '');
          }
        }
        return payload;
      }
      function save() {
        const payload = buildPayload();
        if (!payload) return;
        setError(null);
        postConfig(payload).then(ok => { if (!ok) return; setNotice(tr(t, 'savedLabel', 'Saved. The plugin reloads to apply the new settings.')); })
      }
      async function postConfig(payload) {
        try {
          const r = await fetch('/session-captain/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings: payload }) });
          const data = await r.json();
          if (data && data.ok) { try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANGED_EVENT)); } catch (e) { /* ignore */ } return true; }
          setError((data && data.reason) || 'save failed');
          return false;
        } catch (err) { setError(String(err)); return false; }
      }
      async function toggleChannel(channel) {
        if (!values) return;
        const enabled = !!values[channel + 'Enabled'];
        setError(null); setNotice(null);
        const payload = buildPayload();
        if (!payload) return;
        if (!(await postConfig(payload))) return;
        try {
          const r = await fetch('/session-captain/channels', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, action: enabled ? 'disable' : 'enable' }) });
          const data = await r.json();
          if (data && data.ok) {
            setValues(v => ({ ...(v || {}), [channel + 'Enabled']: !!data.enabled }));
            setNotice((channel === 'max' ? 'MAX' : 'Telegram') + ': ' + (data.enabled ? 'активирован' : 'деактивирован'));
            try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANGED_EVENT)); } catch (e) { /* ignore */ }
          } else setError((data && data.reason) || 'channel failed');
        } catch (err) { setError(String(err)); }
      }
      if (loading) return h('div', { className: 'sc-block' }, h('h2', { className: 'sc-h2' }, tr(t, 'settingsTitle', 'Settings')), h('p', { className: 'sc-fade' }, tr(t, 'loadingLabel', 'Loading…')));
      if (!values) return h('div', { className: 'sc-block' }, h('h2', { className: 'sc-h2' }, tr(t, 'settingsTitle', 'Settings')), h('p', { className: 'sc-fade' }, tr(t, 'unavailableLabel', 'Settings are managed by the captain_config tool. ') + (error || '')));
      return h('div', { className: 'sc-block' },
        h('h2', { className: 'sc-h2' }, tr(t, 'settingsTitle', 'Settings')),
        h('div', null, CONFIG_FIELDS.filter(f => f.key !== 'familyChild' || values.hierarchyTheme === 'family').map(f => h('div', { key: f.key, className: 'sc-row' },
          h('div', { className: 'sc-row-left' }, h('span', { className: 'sc-row-label' }, tr(t, 'cfg_' + f.key, f.label))),
          f.kind === 'boolean'
            ? h('input', { type: 'checkbox', className: 'sc-check', checked: !!values[f.key], onChange: e => setField(f.key, e.target.checked, 'boolean') })
            : f.kind === 'select'
              ? h('select', { className: 'sc-input sc-select', value: values[f.key] ?? '', onChange: e => setField(f.key, e.target.value, 'select') },
                  f.options.map(o => h('option', { key: o.value, value: o.value, title: o.noteKey ? tr(t, o.noteKey, o.note) : undefined }, tr(t, o.labelKey, o.fallback))))
              : f.kind === 'number'
                ? h('input', { type: 'number', className: 'sc-input', value: values[f.key] ?? '', onChange: e => setField(f.key, e.target.value, 'number') })
                : h('input', { type: f.kind === 'secret' ? 'password' : 'text', className: 'sc-input', value: values[f.key] ?? '', autoComplete: 'off', onChange: e => setField(f.key, e.target.value, f.kind) })))),
        h('div', { className: 'sc-actions' },
          h('button', { type: 'button', className: 'sc-btn sc-btn-primary', onClick: save }, tr(t, 'saveLabel', 'Save settings')),
          h('button', { type: 'button', className: 'sc-btn', onClick: () => toggleChannel('max') }, (values.maxEnabled ? 'Деактивировать MAX' : 'Активировать MAX')),
          h('button', { type: 'button', className: 'sc-btn', onClick: () => toggleChannel('tg') }, (values.tgEnabled ? 'Деактивировать Telegram' : 'Активировать Telegram'))),
        notice ? h('p', { className: 'sc-notice' }, notice) : null,
        error ? h('p', { className: 'sc-error' }, error) : null);
    }
    function CaptainPanel(props) {
      const t = props.t;
      const sessionId = props.sessionId;
      const role = props.role || 'none';
      const L = roleLabels(t, props.theme || 'maritime');
      const roleName = roleNameOf(t, s.theme, role);
      const [stage, setStage] = React.useState('idle');
      const [message, setMessage] = React.useState(null);
      function memberCall(action) {
        if (!sessionId) { setStage('error'); setMessage('session id unavailable'); return; }
        setStage('saving');
        fetch('/session-captain/member', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, action }) })
          .then(r => r.json()).then(data => {
            if (data && data.ok) { setStage('done'); setMessage(action === 'add' ? tr(t, 'addedToProject', 'Added to the project.') : tr(t, 'removedFromProject', 'Removed from the project.')); try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANGED_EVENT)); } catch (e) { /* ignore */ } }
            else { setStage('error'); setMessage((data && data.reason) || 'failed'); }
          }).catch(err => { setStage('error'); setMessage(String(err)); });
      }
      function makeCaptain() {
        if (!sessionId) { setStage('error'); setMessage('session id unavailable'); return; }
        setStage('saving');
        fetch('/session-captain/captain', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId }) })
          .then(r => r.json()).then(data => {
            if (data && data.ok) { setStage('done'); setMessage(tr(t, 'captainDone', 'This session is now the Captain.') + (data.project ? ' (' + data.project.name + ')' : '')); try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANGED_EVENT)); } catch (e) { /* ignore */ } }
            else { setStage('error'); setMessage((data && data.reason) || 'failed'); }
          }).catch(err => { setStage('error'); setMessage(String(err)); });
      }
      function admiralCall(action) {
        if (action === 'set' && !sessionId) { setStage('error'); setMessage('session id unavailable'); return; }
        setStage('saving');
        fetch('/session-captain/admiral', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, action }) })
          .then(r => r.json()).then(data => {
            if (data && data.ok) {
              setStage('done');
              setMessage(action === 'set' ? tr(t, 'admiralSet', 'This session is now the Admiral.') : tr(t, 'admiralCleared', 'The Admiral designation was cleared.'));
              try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANGED_EVENT)); } catch (e) { /* ignore */ }
            } else { setStage('error'); setMessage((data && data.reason) || 'failed'); }
          }).catch(err => { setStage('error'); setMessage(String(err)); });
      }
      function checkCaptain() {
        if (!sessionId) { makeCaptain(); return; }
        setStage('saving');
        fetch('/session-captain/captain', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, dryRun: true }) })
          .then(r => r.json()).then(data => {
            if (!data || !data.ok) { setStage('error'); setMessage((data && data.reason) || 'failed'); return; }
            if (data.hasCaptain && data.captainSessionId && data.captainSessionId !== sessionId) { setStage('confirm'); return; }
            makeCaptain();
          }).catch(err => { setStage('error'); setMessage(String(err)); });
      }
      if (stage === 'saving') return h('p', { className: 'sc-fade' }, tr(t, 'loadingLabel', 'Loading…'));
      if (stage === 'done') return h('div', { className: 'sc-block' }, h('h2', { className: 'sc-h2' }, tr(t, 'roleTitle', 'Role')), h('p', { className: 'sc-notice' }, message || tr(t, 'captainDone', 'Done')));
      if (stage === 'error') return h('div', { className: 'sc-block' }, h('h2', { className: 'sc-h2' }, tr(t, 'roleTitle', 'Role')), h('p', { className: 'sc-error' }, String(message)), h('button', { type: 'button', className: 'sc-btn', onClick: () => setStage('idle') }, tr(t, 'cancel', 'Cancel')));
      if (stage === 'confirm') {
        return h('div', { className: 'sc-block' },
          h('p', { className: 'sc-p' }, tr(t, 'captainWarn', 'A project has only one Captain. If another Captain was assigned before, that session becomes an Executor.')),
          h('p', { className: 'sc-p' }, tr(t, 'captainAsk', 'Make this session the Captain anyway?')),
          h('div', { className: 'sc-actions' },
            h('button', { type: 'button', className: 'sc-btn sc-btn-primary', onClick: makeCaptain }, tr(t, 'yesCaptain', 'Yes, make it the Captain')),
            h('button', { type: 'button', className: 'sc-btn', onClick: () => setStage('idle') }, tr(t, 'cancel', 'Cancel'))));
      }
      const buttons = [];
      if (role === 'none') {
        buttons.push(h('button', { type: 'button', className: 'sc-menu-item', onClick: () => memberCall('add') }, tr(t, 'addToProject', 'Add to project')));
        buttons.push(h('button', { type: 'button', className: 'sc-menu-item', onClick: checkCaptain }, tr(t, 'makeCaptain', 'Make this session the Captain')));
      } else if (role === 'executor') {
        buttons.push(h('button', { type: 'button', className: 'sc-menu-item', onClick: checkCaptain }, tr(t, 'makeCaptain', 'Make this session the Captain')));
        buttons.push(h('button', { type: 'button', className: 'sc-menu-item', onClick: () => memberCall('remove') }, tr(t, 'removeFromProject', 'Remove from project')));
      } else if (role === 'captain' || role === 'admiral') {
        buttons.push(h('button', { type: 'button', className: 'sc-menu-item', onClick: checkCaptain }, tr(t, 'makeCaptain', 'Make this session the Captain')));
      }
      const admiralBtn = role === 'admiral'
        ? h('button', { type: 'button', className: 'sc-menu-item', onClick: () => admiralCall('clear') }, tr(t, 'clearAdmiral', 'Clear the Admiral'))
        : h('button', { type: 'button', className: 'sc-menu-item', onClick: () => admiralCall('set') }, tr(t, 'setAdmiral', 'Make this session the Admiral'));
      return h('div', { className: props.compact ? 'sc-dropdown-inner' : 'sc-block' },
        props.compact ? null : h('h2', { className: 'sc-h2' }, tr(t, 'roleTitle', 'Role')),
        h('p', { className: 'sc-p' }, roleName),
        h('div', { className: 'sc-menu' }, ...buttons, admiralBtn));
    }
    function HeaderButton(props) {
      const s = usePluginSettings();
      const t = pickT(props.t, s.language);
      const theme = s.theme;
      const role = useRole(props.sessionId);
      const child = childOf(props.sessionId, s.familyChild);
      const L = roleLabels(t, theme);
      const roleName = roleNameOf(t, s.theme, role);
      const [open, setOpen] = React.useState(false);
      const dialog = open
        ? h('div', { className: 'sc-overlay', onClick: () => setOpen(false) },
            h('div', { role: 'dialog', 'aria-modal': 'true', className: 'sc-modal', onClick: e => e.stopPropagation() },
              h('div', { className: 'sc-modal-head' },
                h('h2', { className: 'sc-h2' }, t('title')),
                h('button', { type: 'button', className: 'sc-btn-icon', onClick: () => setOpen(false), 'aria-label': 'Close' }, '✕')),
              h('div', { className: 'sc-modal-body' }, h(CaptainPanel, { t, sessionId: props.sessionId, role, theme, key: 'captain' }))))
        : null;
      const mounted = dialog && createPortal && typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
      return h('span', { className: 'sc-actions' },
        h('style', { key: 'sc-style' }, STYLE),
        h('button', {
          type: 'button',
          className: 'sc-btn-icon',
          title: roleName,
          'aria-label': roleName,
          onClick: () => setOpen(v => !v),
        }, h(RoleIcon, { role, theme, child })),
        mounted);
    }
    const SHARE_PATH = 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z';
    function ShareIcon() { return h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'currentColor', 'aria-hidden': 'true', style: { display: 'block' } }, h('path', { d: SHARE_PATH })); }
    function SharePanel(props) {
      const t = props.t;
      const [copied, setCopied] = React.useState(false);
      const prompt = t('sharePrompt') || '';
      function copy() {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(prompt).then(() => setCopied(true)).catch(() => setCopied(false));
            return;
          }
        } catch (e) { /* ignore */ }
        setCopied(false);
      }
      return h('div', { className: 'sc-block' },
        h('h2', { className: 'sc-h2' }, tr(t, 'shareTitle', 'Share')),
        h('p', { className: 'sc-fade' }, tr(t, 'shareHint', 'Copy this prompt and send it to another harness to install this plugin.')),
        h('pre', { className: 'sc-pre' }, prompt),
        h('div', { className: 'sc-actions' },
          h('button', { type: 'button', className: 'sc-btn sc-btn-primary', onClick: copy }, copied ? tr(t, 'copied', 'Copied') : tr(t, 'copy', 'Copy')),
          h('a', { className: 'sc-link', href: 'https://github.com/vsduh/dsh-session-captain-seologia', target: '_blank', rel: 'noreferrer' }, 'GitHub')));
    }
    function ShareButton(props) {
      const s = usePluginSettings();
      const t = pickT(props.t, s.language);
      const [open, setOpen] = React.useState(false);
      const label = tr(t, 'shareTitle', 'Share');
      const dialog = open
        ? h('div', { className: 'sc-overlay', onClick: () => setOpen(false) },
            h('div', { role: 'dialog', 'aria-modal': 'true', className: 'sc-modal', onClick: e => e.stopPropagation() },
              h('div', { className: 'sc-modal-head' },
                h('h2', { className: 'sc-h2' }, label),
                h('button', { type: 'button', className: 'sc-btn-icon', onClick: () => setOpen(false), 'aria-label': 'Close' }, '✕')),
              h('div', { className: 'sc-modal-body' }, h(SharePanel, { t }))))
        : null;
      const mounted = dialog && createPortal && typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
      return h('span', { className: 'sc-actions' },
        h('style', { key: 'sc-style' }, STYLE),
        h('button', {
          type: 'button',
          className: props.text ? 'sc-btn' : 'sc-btn-icon',
          title: label,
          'aria-label': label,
          onClick: () => setOpen(v => !v),
        }, props.text ? label : h(ShareIcon, null)),
        mounted);
    }
    function ProgressChip(props) {
      const s = usePluginSettings();
      const t = pickT(props.t, s.language);
      const [p, setP] = React.useState(null);
      React.useEffect(() => {
        let alive = true;
        function load() {
          fetch('/session-captain/progress?sessionId=' + encodeURIComponent(props.sessionId || ''))
            .then(r => r.json())
            .then(d => { if (alive && d && d.ok) setP(d) })
            .catch(() => {});
        }
        load();
        const onChange = () => { if (alive) load() };
        if (typeof window !== 'undefined') window.addEventListener(CHANGED_EVENT, onChange);
        const timer = setInterval(() => { if (alive && !document.hidden) load() }, 15000);
        return () => { alive = false; if (typeof window !== 'undefined') window.removeEventListener(CHANGED_EVENT, onChange); clearInterval(timer) };
      }, [props.sessionId]);
      if (!p || p.role === 'none') return null;
      const label = p.stage ? p.stage : (p.running ? tr(t, 'progressWorking', 'Working') : tr(t, 'progressIdle', 'Waiting'));
      const attempts = p.attempts > 0 ? ' · ' + p.attempts + ' ' + tr(t, 'progressAttempts', 'attempts') : '';
      return h('span', { className: 'sc-progress-chip', title: [p.lastToolName, p.lastAssistantText].filter(Boolean).join('\n') }, label + attempts);
    }
    function SessionRowProgress(props) {
      const s = usePluginSettings();
      const t = pickT(props.t, s.language);
      const [p, setP] = React.useState(null);
      React.useEffect(() => {
        let alive = true;
        function load() {
          fetch('/session-captain/progress?sessionId=' + encodeURIComponent(props.sessionId || ''))
            .then(r => r.json())
            .then(d => { if (alive && d && d.ok) setP(d) })
            .catch(() => {});
        }
        load();
        const onChange = () => { if (alive) load() };
        if (typeof window !== 'undefined') window.addEventListener(CHANGED_EVENT, onChange);
        const timer = setInterval(() => { if (alive && !document.hidden) load() }, 20000);
        return () => { alive = false; if (typeof window !== 'undefined') window.removeEventListener(CHANGED_EVENT, onChange); clearInterval(timer) };
      }, [props.sessionId]);
      if (!p || p.role === 'none') return null;
      let pct = typeof p.progress === 'number' ? p.progress : null;
      if (pct === null) {
        const st = String(p.stage || '').toLowerCase();
        if (/done|готов|заверш|complete/.test(st)) pct = 100;
        else if (/verif|провер/.test(st)) pct = 80;
        else if (/edit|правк|fix|исправ/.test(st)) pct = 50;
        else if (/analy|анализ|research|исслед/.test(st)) pct = 15;
      }
      if (pct === null) {
        if (!p.running) return null;
        return h('span', { className: 'sc-row-progress', title: p.stage || tr(t, 'progressWorking', 'Working') }, h('span', { className: 'sc-row-progress-dot' }));
      }
      pct = Math.max(0, Math.min(100, Math.round(pct)));
      const color = 'hsl(' + (120 * (pct / 100)) + ',72%,50%)';
      const eta = (typeof p.remainingMs === 'number' && p.remainingMs > 0) ? '~' + fmtDuration(p.remainingMs) : '';
      return h('span', { className: 'sc-row-progress', title: (p.stage ? p.stage + ' · ' : '') + pct + '%' + (eta ? ' · осталось ' + eta : '') },
        h('span', { className: 'sc-row-progress-bar' }, h('span', { className: 'sc-row-progress-fill', style: { width: pct + '%', background: color } })),
        h('span', { className: 'sc-row-progress-text', style: { color } }, pct + '%'),
        eta ? h('span', { className: 'sc-row-progress-eta' }, eta) : null);
    }
    function ProgressBoard(props) {
      const t = props.t;
      const [data, setData] = React.useState(null);
      React.useEffect(() => {
        let alive = true;
        function load() {
          fetch('/session-captain/overview').then(r => r.json()).then(d => { if (alive && d && d.ok) setData(d) }).catch(() => {});
        }
        load();
        const timer = setInterval(() => { if (alive && !document.hidden) load() }, 20000);
        return () => { alive = false; clearInterval(timer) };
      }, []);
      if (!data || !data.projects || data.projects.length === 0) return null;
      return h('div', { className: 'sc-block' },
        h('h2', { className: 'sc-h2' }, tr(t, 'progressBoardTitle', 'Project progress')),
        ...data.projects.map(p => h('div', { key: p.id, className: 'sc-progress-project' },
          h('div', { className: 'sc-progress-project-name' }, p.name),
          h('ul', { className: 'sc-list' }, p.members.map(m => h('li', { key: m.sessionId, className: 'sc-code' },
            (m.title || m.sessionId) + ' · ' + (m.stage || (m.running ? tr(t, 'progressWorking', 'Working') : tr(t, 'progressIdle', 'Waiting'))) + (m.attempts ? ' · ' + m.attempts : '')))))));
    }
    function Section(props) {
      const s = usePluginSettings();
      const t = pickT(props.t, s.language);
      const L = roleLabels(t, s.theme);
      return h('div', { className: 'sc-root' },
        h('style', { key: 'sc-style' }, STYLE),
        h('h1', { className: 'sc-h1' }, t('title')),
        h('p', { className: 'sc-intro' }, t('intro')),
        h(ConfigForm, { t, key: 'config' }),
        h('h2', { className: 'sc-h2' }, tr(t, 'rolesTitle', 'Roles')),
        h('ul', { className: 'sc-list' },
          h('li', null, L.top + ' — ' + tr(t, 'roleTopDesc', 'commands all projects')),
          h('li', null, L.mid + ' — ' + tr(t, 'roleMidDesc', 'leads a project')),
          h('li', null, L.bottom + ' — ' + tr(t, 'roleBottomDesc', 'works on tasks and reports'))),
        h('h2', { className: 'sc-h2' }, t('toolsTitle')),
        h('h3', { className: 'sc-h3' }, tr(t, 'adminTitle', 'Project management')),
        h('ul', { className: 'sc-list' }, TOOLS.admin.map(toolRow)),
        h('h3', { className: 'sc-h3' }, L.mid + ' / ' + L.top),
        h('ul', { className: 'sc-list' }, TOOLS.captain.map(toolRow)),
        h('h3', { className: 'sc-h3' }, L.bottom),
        h('ul', { className: 'sc-list' }, TOOLS.executor.map(toolRow)),
        h('h3', { className: 'sc-h3' }, L.top),
        h('ul', { className: 'sc-list' }, TOOLS.director.map(toolRow)),
        h('h3', { className: 'sc-h3' }, tr(t, 'adviserTitle', 'Adviser')),
        h('ul', { className: 'sc-list' }, TOOLS.adviser.map(toolRow)),
        h('h2', { className: 'sc-h2' }, t('howTitle')),
        tr(t, 'howLead', '') ? h('p', { className: 'sc-p' }, tr(t, 'howLead', '')) : null,
        h('ol', { className: 'sc-list' },
          h('li', null, t('how1')),
          h('li', null, t('how2')),
          h('li', null, t('how3')),
          tr(t, 'how4', '') ? h('li', null, t('how4')) : null),
        h('h2', { className: 'sc-h2' }, t('loopTitle')),
        h('p', { className: 'sc-p' }, t('loop')),
        h('p', null, h('a', { className: 'sc-link', href: 'https://www.SEOlogia.pro' }, 'www.SEOlogia.pro')));
    }
    // -----------------------------------------------------------------------
    // Самообновление плагина из GitHub: баннер «вышла новая версия — обновить?»
    // (Host-половина: updater.js, loopback-маршруты /session-captain/update/…)
    // -----------------------------------------------------------------------
    const DSU_API = '/session-captain/update';
    const DSU_CSS = [
      '.dsu-root { position:fixed; right:16px; bottom:16px; z-index:65; width:min(430px, calc(100vw - 32px)); box-sizing:border-box; padding:13px 15px 12px; border-radius:12px; border:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35)); background:var(--dsw-alias-bg-layer-2, #20242c); color:var(--dsw-alias-label-primary, #e6e8ee); box-shadow:0 10px 32px rgba(0,0,0,.35); font-family:inherit; font-size:13px; line-height:1.45; pointer-events:auto; }',
      '.dsu-root.dsu-left { right:auto; left:16px; }',
      '.dsu-root.dsu-top { bottom:auto; top:72px; }',
      '.dsu-head { display:flex; align-items:center; gap:8px; font-weight:600; font-size:13.5px; margin-bottom:5px; }',
      '.dsu-dot { width:8px; height:8px; border-radius:50%; background:var(--dsw-alias-brand-primary, #4d8dff); flex:none; }',
      '.dsu-text { color:var(--dsw-alias-label-secondary, #b7bdc9); overflow-wrap:anywhere; }',
      '.dsu-text b { color:var(--dsw-alias-label-primary, #e6e8ee); font-weight:600; }',
      '.dsu-notes { margin-top:5px; white-space:pre-wrap; max-height:78px; overflow:auto; color:var(--dsw-alias-label-tertiary, #8c94a3); font-size:12px; }',
      '.dsu-actions { display:flex; align-items:center; gap:8px; margin-top:10px; flex-wrap:wrap; }',
      '.dsu-btn { display:inline-flex; align-items:center; justify-content:center; height:30px; padding:0 13px; border-radius:8px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; font-size:12.5px; font-weight:500; cursor:pointer; }',
      '.dsu-btn:hover { filter:brightness(1.08); }',
      '.dsu-btn:disabled { opacity:.55; cursor:default; }',
      '.dsu-btn-primary { background:var(--dsw-alias-brand-primary, #4d8dff); border-color:transparent; color:#fff; }',
      '.dsu-link { color:var(--dsw-alias-brand-primary, #4d8dff); text-decoration:none; font-size:12.5px; margin-left:auto; }',
      '.dsu-link:hover { text-decoration:underline; }',
      '.dsu-x { margin-left:auto; background:transparent; border:none; color:var(--dsw-alias-label-tertiary); cursor:pointer; font-size:16px; line-height:1; padding:2px 4px; }',
      '.dsu-err { color:var(--dsw-alias-state-error-primary, #f26b6b); margin-top:6px; font-size:12px; overflow-wrap:anywhere; }',
    ].join('\n');
    const DSU_PHASE = { downloading: 'Загружаю архив с GitHub…', extracting: 'Распаковываю архив…', applying: 'Заменяю файлы плагина…', reloading: 'Перезагружаю плагин…', done: 'Готово' };
    function DsuErrorNote({ text }) { return h('div', { className: 'dsu-err' }, text); }
    function PluginUpdateBanner() {
      const [state, setState] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [note, setNote] = React.useState('');
      const [hiddenToken, setHiddenToken] = React.useState('');
      React.useEffect(() => {
        let alive = true;
        async function tick() {
          try {
            const r = await fetch(DSU_API + '/status', { cache: 'no-store' });
            if (!r.ok) return;
            const d = await r.json();
            if (alive && d && d.ok) setState(d);
          } catch (e) { /* host half may be reloading */ }
        }
        tick();
        const timer = setInterval(tick, 30000);
        const onFocus = () => tick();
        window.addEventListener('focus', onFocus);
        return () => { alive = false; clearInterval(timer); window.removeEventListener('focus', onFocus); };
      }, []);
      const installing = !!(state && state.installing);
      React.useEffect(() => {
        if (!installing) return undefined;
        let alive = true;
        const timer = setInterval(async () => {
          try {
            const r = await fetch(DSU_API + '/status', { cache: 'no-store' });
            if (!r.ok) return;
            const d = await r.json();
            if (alive && d && d.ok) setState(d);
          } catch (e) { /* ignore */ }
        }, 1000);
        return () => { alive = false; clearInterval(timer); };
      }, [installing]);
      async function post(suffix, body) {
        const r = await fetch(DSU_API + suffix, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
        let d = null;
        try { d = await r.json(); } catch (e) { /* ignore */ }
        return { status: r.status, data: d };
      }
      async function install() {
        setBusy(true); setNote('');
        try {
          const res = await post('/install', { version: state && state.latestVersion });
          if (res.data && res.data.snapshot) setState(res.data.snapshot);
          if (!res.data || res.data.ok === false) {
            const reason = (res.data && (res.data.error || res.data.reason)) || ('HTTP ' + res.status);
            setNote(String(reason));
            if (res.data && res.data.reason === 'up-to-date' && res.data.snapshot) setState(res.data.snapshot);
          }
        } catch (e) { setNote(String((e && e.message) || e)); }
        finally { setBusy(false); }
      }
      async function dismiss() {
        try {
          const res = await post('/dismiss', { version: state && state.latestVersion });
          if (res.data && res.data.ok) setState(res.data);
        } catch (e) { /* ignore */ }
      }
      if (!state) return null;
      const current = String(state.currentVersion || '');
      const latest = String(state.latestVersion || '');
      const li = state.lastInstall || null;
      const age = li && li.at ? Date.now() - Date.parse(li.at) : Infinity;
      const justUpdated = !!(li && li.ok && li.version === current && age >= 0 && age < 10 * 60 * 1000);
      let mode = '';
      if (installing) mode = 'installing';
      else if (state.phase === 'error' && state.installError) mode = 'error';
      else if (state.hasUpdate && !state.dismissed) mode = 'update';
      else if (justUpdated && !li.restartRequired) mode = 'updated';
      else if (li && li.restartRequired && li.version === current) mode = 'restart';
      if (!mode) return null;
      const token = mode + '|' + latest + '|' + (li && li.at ? li.at : '') + '|' + (li && li.restartReason ? li.restartReason : '') + '|' + (state.installError || '');
      if (hiddenToken === token) return null;
      const close = () => setHiddenToken(token);
      const rootCls = 'dsu-root';
      let body = null;
      if (mode === 'update') {
        body = h(React.Fragment, null,
          h('div', { className: 'dsu-head' }, h('span', { className: 'dsu-dot' }), 'Доступно обновление плагина «' + state.title + '»'),
          h('div', { className: 'dsu-text' }, 'Вышла новая версия ', h('b', null, latest), ' — обновиться? У вас установлена ', h('b', null, current), '.'),
          state.notes ? h('div', { className: 'dsu-notes' }, state.notes) : null,
          h('div', { className: 'dsu-actions' },
            h('button', { type: 'button', className: 'dsu-btn dsu-btn-primary', disabled: busy, onClick: install }, busy ? 'Запускаю…' : 'Обновить'),
            h('button', { type: 'button', className: 'dsu-btn', disabled: busy, onClick: dismiss }, 'Позже'),
            state.releaseUrl ? h('a', { className: 'dsu-link', href: state.releaseUrl, target: '_blank', rel: 'noreferrer noopener' }, 'Что нового ↗') : null),
          note ? h(DsuErrorNote, { text: note }) : null);
      } else if (mode === 'installing') {
        body = h(React.Fragment, null,
          h('div', { className: 'dsu-head' }, h('span', { className: 'dsu-dot' }), 'Обновляю плагин «' + state.title + '» до ' + latest),
          h('div', { className: 'dsu-text' }, DSU_PHASE[state.phase] || 'Обновляю…'));
      } else if (mode === 'error') {
        body = h(React.Fragment, null,
          h('div', { className: 'dsu-head' }, h('span', { className: 'dsu-dot' }), 'Не удалось обновить плагин «' + state.title + '»'),
          h('div', { className: 'dsu-text' }, state.installError || 'Неизвестная ошибка'),
          h('div', { className: 'dsu-actions' },
            state.hasUpdate ? h('button', { type: 'button', className: 'dsu-btn dsu-btn-primary', disabled: busy, onClick: install }, 'Повторить') : null,
            h('button', { type: 'button', className: 'dsu-btn', onClick: close }, 'Скрыть')));
      } else if (mode === 'updated') {
        body = h(React.Fragment, null,
          h('div', { className: 'dsu-head' }, h('span', { className: 'dsu-dot' }), 'Плагин «' + state.title + '» обновлён'),
          h('div', { className: 'dsu-text' }, 'Установлена версия ', h('b', null, current), '. Плагин перезагружен.'),
          h('div', { className: 'dsu-actions' }, h('button', { type: 'button', className: 'dsu-btn', onClick: close }, 'Скрыть')));
      } else if (mode === 'restart') {
        body = h(React.Fragment, null,
          h('div', { className: 'dsu-head' }, h('span', { className: 'dsu-dot' }), 'Обновление плагина «' + state.title + '» установлено'),
          h('div', { className: 'dsu-text' }, 'Версия ', h('b', null, current), ' записана на диск. Перезапустите DeepSeek Harness, чтобы применить её.' + (li && li.restartReason ? ' Причина: ' + li.restartReason : '')),
          h('div', { className: 'dsu-actions' }, h('button', { type: 'button', className: 'dsu-btn', onClick: close }, 'Скрыть')));
      }
      return h('div', { className: rootCls, role: 'status', 'aria-live': 'polite' }, h('style', null, DSU_CSS), body);
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'session-captain-update',
          order: 600,
        }, PluginUpdateBanner)), 'session-captain: update banner');
        ctx.effect(() => ctx.locale.register(NS, MERGED), 'session-captain: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'session-captain',
          order: 60,
          label: () => t('title'),
        }, (props) => h(Section, { t, ...props }))), 'session-captain: settings page');
        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'session-captain',
          order: 1000,
          label: () => t('title'),
        }, (props) => h(HeaderButton, { t, ...props }))), 'session-captain: header entry');
        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'session-captain-share',
          order: 990,
          label: () => tr(t, 'shareTitle', 'Share'),
        }, (props) => h(ShareButton, { t, ...props }))), 'session-captain: header share');
        ctx.effect(() => ctx.slots.inject('settings.action', () => ctx.slots.register({
          name: 'settings.action',
          id: 'session-captain-share',
          order: 10,
          label: () => tr(t, 'shareTitle', 'Share'),
        }, (props) => h(ShareButton, { t, text: true, ...props }))), 'session-captain: settings share');
        ctx.effect(() => ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({
          name: 'sidebar.session.row.trailing',
          id: 'session-captain-role',
          order: 10,
        }, (props) => h(SessionRowIcon, { t, ...props }))), 'session-captain: sidebar role');
        ctx.effect(() => ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({
          name: 'sidebar.session.row.trailing',
          id: 'session-captain-progress',
          order: 5,
        }, (props) => h(SessionRowProgress, { t, ...props }))), 'session-captain: sidebar progress');
        ctx.effect(() => ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'session-captain-role',
          order: 10,
        }, (props) => h(SessionMenuRole, { t, ...props }))), 'session-captain: session menu role');
        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'session-captain-progress',
          order: 1005,
          label: () => 'progress',
        }, (props) => h(ProgressChip, { t, ...props }))), 'session-captain: header progress');
      },
    };
  },
});
