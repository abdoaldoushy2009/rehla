/* Rehla copy dictionary. Every word the app says lives here, not inline.
   English is the default on a fresh device; Arabic is one tap away in Account,
   and the choice is remembered per device.
   Rules that are not negotiable:
   - his own habit names, subject names and video titles are never translated;
   - country names stay as they are, they are proper nouns and match the flags;
   - the app's own product words (streak, session) stay English, he says them that way. */

const AR = {
  /* ---------- nav and section titles ---------- */
  'Board': 'الرئيسية',
  'Map': 'الخريطة',
  'Countries': 'البلاد',
  'Passport': 'الجواز',
  'Listen': 'الاستماع',
  'Account': 'حسابي',
  'Crew': 'الشلة',
  'Habits': 'العادات',

  /* ---------- board ---------- */
  'Your board': 'لوحتك',
  'Today': 'النهاردة',
  'Start a flight': 'ابدأ رحلة',
  'Start flight': 'ابدأ الرحلة',
  'Fly': 'طِر',
  'Fly it now': 'طِر دلوقتي',
  'Fly on to': 'طِر بعد كده لـ',
  'No flight is running.': 'مفيش رحلة شغالة.',
  'Up next': 'الجاي',
  'Streak, challenge or fly with someone': 'Streak أو تحدي أو طيران مع حد',
  'Hours of study today': 'ساعات مذاكرة النهاردة',
  'Study time': 'وقت المذاكرة',
  'Subjects': 'المواد',
  'Fly a few sessions and your subjects appear here.': 'طِر كام session والمواد تظهر هنا.',
  'Your streak': 'الـ streak بتاعك',
  'best day': 'أحسن يوم',
  'longest flight': 'أطول رحلة',
  'nothing today yet': 'لسه مفيش حاجة النهاردة',
  'hours': 'ساعات',
  'days': 'يوم',
  'km reach': 'كم مدى',
  'visits': 'زيارات',
  'locked': 'مقفول',
  'none': 'مفيش',
  'nothing': 'مفيش',
  'optional': 'اختياري',
  'or': 'أو',
  'All': 'الكل',
  'Day': 'يوم',
  'Month': 'شهر',
  'Year': 'سنة',
  'Sleep': 'نوم',
  'The week in numbers': 'الأسبوع بالأرقام',
  'This week': 'الأسبوع ده',
  'Daily challenge': 'تحدي اليوم',
  'Daily goal': 'هدف اليوم',
  'Daily goal off': 'هدف اليوم مقفول',
  'Streak': 'Streak',
  'day streak': 'يوم ورا بعض',
  'badges': 'بادجات',
  'badge': 'بادج',
  'Badges': 'البادجات',
  'Locked': 'مقفول',
  'See your badges': 'شوف البادجات',
  'of': 'من',
  'earned': 'اتأخدوا',
  'kept in your passport': 'محفوظين في الجواز',
  'Wood': 'خشب',
  'Bronze': 'برونز',
  'Silver': 'فضي',
  'Gold': 'ذهبي',
  'Diamond': 'ألماز',
  'Platinum': 'بلاتيني',
  'Titanium': 'تيتانيوم',
  'Obsidian': 'أوبسيديان',
  'Verify': 'تحقق',
  'Issuer page': 'صفحة الجهة',
  '10 hours': '10 ساعات',
  '20 hours': '20 ساعة',
  '30 hours': '30 ساعة',
  '40 hours': '40 ساعة',
  '50 hours': '50 ساعة',
  '60 hours': '60 ساعة',
  '70 hours': '70 ساعة',
  '80 hours': '80 ساعة',
  '90 hours': '90 ساعة',
  '100 hours': '100 ساعة',
  'hours badge': 'بادج ساعات',
  'Best day': 'أحسن يوم',
  'Best streak': 'أطول streak',
  'countries landed': 'بلاد وصلتها',
  'country landed': 'بلد وصلتها',
  'Exam mode': 'وضع الامتحان',
  'Focus mode': 'وضع التركيز',
  'Focus mode — stop the flight to leave': 'وضع التركيز — وقّف الرحلة عشان تخرج',
  'In reach now': 'تقدر توصل لـ',
  'Beyond your reach': 'أبعد من مداك',
  'Landed': 'وصلت',
  'Pick today\'s country': 'اختار بلد النهاردة',
  'Pick another country': 'اختار بلد تاني',
  'Pick a country on the globe first.': 'اختار بلد من الكورة الأول.',
  'Start now, land at': 'ابدأ دلوقتي، توصل الساعة',
  'Study as a flight. Pick a country, its real flight time is your study time, and the map opens as you land.':
    'المذاكرة رحلة. اختار بلد، وقت الطيران الحقيقي هو وقت مذاكرتك، والخريطة بتفتح كل ما توصل.',
  'Exam mode: this flight cannot be paused, and if you leave the page for more than five minutes it is lost. The app cannot stop you switching apps or closing the tab — it only refuses to credit a flight you leave.':
    'وضع الامتحان: الرحلة دي مش بتتوقف، ولو سبت الصفحة أكتر من خمس دقايق بتضيع. التطبيق مش بيمنعك تفتح تطبيق تاني أو تقفل التاب، هو بس مش بيحسبلك رحلة سبتها.',
  'The screen is kept awake where the browser allows it. If you leave the page, the clock keeps the true time and picks up where it should.':
    'الشاشة بتفضل صاحية لو المتصفح سامح. لو سبت الصفحة، الساعة بتحسب الوقت الحقيقي وترجع تكمل من مكانها.',

  /* ---------- habits ---------- */
  'Today\'s habits': 'عادات النهاردة',
  'Your own habits, day by day': 'عاداتك، يوم بيوم',
  'habits, ticks this month': 'عادة، علامات الشهر ده',
  'Add a habit': 'ضيف عادة',
  'Add habit': 'ضيف عادة',
  'New habit': 'عادة جديدة',
  'Edit habit': 'تعديل العادة',
  'Name': 'الاسم',
  'Name it': 'سميها',
  'Name, icon and colour': 'الاسم والشكل واللون',
  'Give the habit a name': 'اكتب اسم للعادة',
  'Icon': 'الشكل',
  'Colour': 'اللون',
  'Delete habit': 'امسح العادة',
  'Delete': 'امسح',
  'Keep it': 'سيبها',
  'Done': 'تم',
  'Add': 'ضيف',
  'Save': 'احفظ',
  'Remove': 'شيل',
  'Add a glass': 'ضيف كوباية',
  'Study ticks itself from your flights, so it cannot be deleted or renamed. Every other habit on the board you can rename, recolour or remove.':
    'عادة Study بتتحسب لوحدها من رحلاتك، فمش بتتمسح ولا يتغير اسمها. أي عادة تانية تقدر تغير اسمها أو لونها أو تشيلها.',
  'bolt': 'صاعقة',
  'book': 'كتاب',
  'cup': 'كوباية',
  'drop': 'نقطة',
  'gym': 'جيم',
  'heart': 'قلب',
  'moon': 'قمر',
  'pen': 'قلم',

  /* ---------- countries + passport ---------- */
  'All countries': 'كل البلاد',
  'Every country, with the hours it really takes': 'كل بلد، بالساعات الحقيقية',
  'Loading the map…': 'بيحمّل الخريطة…',
  'COUNTRIES': 'بلاد',
  'KM REACH': 'كم مدى',
  'HOURS': 'ساعات',
  'No countries landed yet. Finish one flight and it moves up here with its date.':
    'لسه ما وصلتش بلد. خلّص رحلة واحدة وتطلع هنا بتاريخها.',
  'Already in your passport': 'موجود في الجواز',
  'landed, with dates': 'وصلتها، بالتواريخ',
  'Nothing open in reach. Land a shorter flight and the next one opens.':
    'مفيش حاجة قريبة. وصّل رحلة أقصر واللي بعدها يفتح.',
  'Locked — extend your reach': 'مقفول — وسّع مداك',
  'No sourced facts for this country yet.': 'مفيش معلومات موثقة عن البلد دي لسه.',
  'Not enough data for this country yet.': 'مفيش بيانات كفاية عن البلد دي لسه.',
  'PASSPORT': 'جواز سفر',
  'PASSPORT · DATA PAGE': 'الجواز · صفحة البيانات',
  'PASSPORT NO.': 'رقم الجواز',
  'NAME': 'الاسم',
  'TYPE': 'النوع',
  'ISSUED': 'تاريخ الإصدار',
  'ENTRY STAMPS': 'أختام الدخول',
  'ENTRY': 'دخول',
  'IMMIGRATION': 'الجوازات',
  'No stamps yet.': 'مفيش أختام لسه.',
  'Finish a flight and the first one is struck here.': 'خلّص رحلة وأول ختم يتحط هنا.',
  'This passport records study flights only. Every stamp is a country you reached and finished.':
    'الجواز ده بيسجل رحلات المذاكرة بس. كل ختم بلد وصلتها وخلصتها.',
  'Each stamp marks a study flight you finished. They are a keepsake of the work, not immigration stamps.':
    'كل ختم معناه رحلة مذاكرة خلصتها. دي ذكرى للشغل، مش أختام جوازات حقيقية.',

  /* ---------- listen ---------- */
  'Your library': 'مكتبتك',
  'Your music': 'مزيكتك',
  'Add a track': 'ضيف تراك',
  'Add a track in Listen first': 'ضيف تراك في Listen الأول',
  'Create a playlist': 'اعمل playlist',
  'Play this playlist': 'شغّل الـ playlist دي',
  'Play': 'شغّل',
  'Play or pause': 'شغّل أو وقّف',
  'Next': 'اللي بعده',
  'Previous': 'اللي قبله',
  'Seek': 'تنقّل',
  'Shuffle': 'عشوائي',
  'Repeat': 'تكرار',
  'Mute': 'اسكت',
  'Playback speed': 'سرعة التشغيل',
  'Full player': 'المشغّل كامل',
  'Close the player': 'اقفل المشغّل',
  'Open in Listen': 'افتح في Listen',
  'Next page': 'الصفحة اللي بعدها',
  'Previous page': 'الصفحة اللي قبلها',
  'Nothing added yet. Add a file or a link below and it shows up here.':
    'مفيش حاجة لسه. ضيف ملف أو لينك تحت وهيظهر هنا.',
  'Nothing added yet. Add a file or a link in Listen and it shows up here.':
    'مفيش حاجة لسه. ضيف ملف أو لينك في Listen وهيظهر هنا.',
  'Nothing else added yet. Add more in Listen.': 'مفيش حاجة تانية. ضيف كمان في Listen.',
  'Any YouTube link, playing while you fly': 'أي لينك يوتيوب، شغال وانت طاير',
  'Any YouTube link you add plays here, on this screen.': 'أي لينك يوتيوب تضيفه بيشتغل هنا، على الشاشة دي.',
  'Nothing loads until you turn it on.': 'مفيش حاجة بتتحمّل غير لما تشغّلها.',

  /* ---------- crew ---------- */
  'Nobody added to their crew yet.': 'لسه محدش ضاف حد في الشلة.',
  'Add someone below, then you can start a streak with them or send them a challenge.':
    'ضيف حد تحت، وبعدها تقدر تبدأ streak معاه أو تبعتله تحدي.',
  'Open a friend from Crew.': 'افتح صاحب من الشلة.',
  'Open a work group from Crew.': 'افتح group من الشلة.',
  'No messages yet. Say hello.': 'مفيش رسايل لسه. سلّم عليه.',
  'A work group is for people who study together. Everyone in it sees the messages and the photos sent here.':
    'الـ group دي لناس بتذاكر مع بعض. كل اللي فيها بيشوف الرسايل والصور اللي تتبعت هنا.',
  'Their name': 'اسمه',
  'Everyone here is on this phone, so both sides are ticked here. A streak that the other person ticks on their own phone needs the account backend, which this build does not have yet.':
    'كل اللي هنا على التليفون ده، فالطرفين بيتعلموا هنا. الـ streak اللي الطرف التاني بيعلمها من تليفونه محتاجة حساب مربوط، والبناء ده لسه مفيهوش.',

  /* ---------- account ---------- */
  'Language': 'اللغة',
  'English is the default. Arabic is one tap away, and the choice is remembered on this device.':
    'الإنجليزي هو الأساس. العربي على بعد دوسة، واختيارك بيتحفظ على الجهاز ده.',
  'Arabic is the default. Your choice is remembered on this device only.':
    'العربي هو الأساس. اختيارك بيتحفظ على الجهاز ده بس.',
  'English': 'إنجليزي',
  'Arabic': 'عربي',
  'Log in': 'دخول',
  'Sign in': 'دخول',
  'Sign up': 'حساب جديد',
  'Create account': 'اعمل حساب',
  'Log out': 'خروج',
  'Sign out': 'خروج',
  'Email': 'الإيميل',
  'Password': 'الباسورد',
  'Forgot your password?': 'نسيت الباسورد؟',
  'Welcome back': 'نورت تاني',
  'Continue with Google': 'كمّل بجوجل',
  'Continue as a guest - progress stays on this phone': 'كمّل كضيف - تقدمك يفضل على التليفون ده',
  'Sign in and your flights come with you.': 'سجّل دخول ورحلاتك تيجي معاك.',
  'Your flights, streak and passport on every device': 'رحلاتك والـ streak والجواز على أي جهاز',
  'Save your progress': 'احفظ تقدمك',
  'Your name': 'اسمك',
  'Flying as': 'طاير باسم',
  'or with email': 'أو بالإيميل',
  'About': 'عن التطبيق',
  'Privacy': 'الخصوصية',
  'Turn on': 'شغّل',
  'Off': 'مقفول',
  'auto': 'تلقائي',
  'Auto': 'تلقائي',
  'Light': 'فاتح',
  'Dark': 'غامق',
  'Light glass': 'فاتح شفاف',
  'Dark glass': 'غامق شفاف',
  'Share': 'شارك',
  'Share your journey': 'شارك رحلتك',
  'hours total': 'ساعات إجمالي',
  'hours this week': 'ساعات الأسبوع ده',
  'hours last night': 'ساعات آخر ليلة',
  'hours December': 'ساعات ديسمبر',
  'min today': 'دقيقة النهاردة',
  'Everything you have flown is stored in this browser only. Sign in and it follows you to any device.':
    'كل اللي طيرته متخزن في المتصفح ده بس. سجّل دخول وييجي معاك على أي جهاز.',
  'Your password is held by Firebase, never by this app. Nothing is shared with anyone else, and no one can find you in the app until you add them yourself.':
    'الباسورد محفوظ عند Firebase، مش عند التطبيق. مفيش حاجة بتتشارك مع حد، ومحدش يقدر يلاقيك في التطبيق غير لما تضيفه بنفسك.',

  /* the share sheet */
  'Your own numbers, nothing made up.': 'أرقامك الحقيقية، مفيش حاجة متألفة.',
  'Share opens your phone\'s own sheet, so it goes straight into WhatsApp or LinkedIn. Save puts the picture in your photos.':
    'المشاركة بتفتح شيت التليفون نفسه، فبتروح على طول لواتساب أو LinkedIn. الحفظ بيحط الصورة في صورك.',
  'Drawing your card…': 'بيرسم الكارت…',
  'Your journey card': 'كارت رحلتك',
  /* the card after a landing */
  'Capital': 'العاصمة',
  'Currency': 'العملة',
  'Independent since': 'استقلت سنة',
  'Area': 'المساحة',
  'Area:': 'المساحة:',
  'Population': 'السكان',
  'Population:': 'السكان:',
  'Share this flight': 'شارك الرحلة دي',
  'Your reach grew by': 'مداك كبر',
  'Not enough data for this country yet.': 'مفيش بيانات كفاية عن البلد دي لسه.',
  /* notifications */
  'Notifications': 'الإشعارات',
  'Get a nudge when the day is running out': 'خد تنبيه لو اليوم بيخلص',
  'On the iPhone': 'على الآيفون',
  'Add Rehla to your Home Screen first: Share, then Add to Home Screen. Notifications cannot reach a Safari tab.':
    'ضيف رحلة على الشاشة الرئيسية الأول: من Share، بعدين Add to Home Screen. الإشعارات مش بتوصل لتاب في Safari.',
  'Blocked in this browser': 'المتصفح قافلها',
  'Allow notifications for this site in the browser settings, then come back.':
    'اسمح بالإشعارات للموقع ده من إعدادات المتصفح، وبعدين ارجع.',
  'An evening nudge when today has no study in it, and a reminder about half an hour before a class. Nothing else.':
    'تنبيه بالليل لو النهاردة مفيهاش مذاكرة، وتذكير قبل الـ class بنص ساعة تقريبًا. مفيش حاجة تانية.',
  'Turn off': 'اقفلها',
  'Removes this device. Nothing is sent here again.': 'بيشيل الجهاز ده. مفيش حاجة تتبعت هنا تاني.',
  'Turn on notifications': 'شغّل الإشعارات',
  'Notifications are on for this device': 'الإشعارات شغالة على الجهاز ده',
  'On the iPhone, add Rehla to your Home Screen first': 'على الآيفون، ضيف رحلة على الشاشة الرئيسية الأول',
  'This browser is blocking notifications for the site': 'المتصفح قافل الإشعارات للموقع',
  'This browser cannot receive notifications': 'المتصفح ده مش بيستقبل إشعارات',
  'Could not turn notifications on': 'معرفتش أشغّل الإشعارات',
  'Notifications are off for this device': 'الإشعارات مقفولة على الجهاز ده',
  'off': 'مقفول',
  'on': 'شغال',

  /* ---------- misc ---------- */
  'Close': 'اقفل',
  'Start': 'ابدأ',
  'Start here': 'ابدأ من هنا',
  'Working…': 'بيشتغل…',
  'That track did not play. Check the file or the link.': 'التراك ده ما اشتغلش. شوف الملف أو اللينك.',
  'The countries did not load. Check the connection and reload.':
    'البلاد ما حمّلتش. شوف النت واعمل reload.',
  'Could not get your location — still using Assiut': 'معرفتش أجيب موقعك — لسه بستخدم أسيوط',
  'Could not read that photo': 'معرفتش أقرا الصورة دي',
  'Add a photo to your record': 'ضيف صورة لسجلك',
  'Add a photo · it follows your account once you sign in': 'ضيف صورة · بتتبع حسابك لما تسجل دخول',
  'Check Study for today': 'علّم Study للنهاردة',
  'Sections': 'الأقسام',
  'Log in or sign up': 'دخول أو حساب جديد',
  'Hours slept last night': 'ساعات النوم آخر ليلة',
  'YouTube controls (for Skip Ad)': 'أدوات يوتيوب (عشان تتخطى الإعلان)',
  "YouTube controls: show YouTube's own bar so you can press Skip Ad":
    'أدوات يوتيوب: تظهر شريط يوتيوب عشان تدوس تخطي الإعلان',
  'Rehla': 'رحلة',

  /* days */
  'Monday': 'الاتنين', 'Tuesday': 'التلات', 'Wednesday': 'الأربع', 'Thursday': 'الخميس',
  'Friday': 'الجمعة', 'Saturday': 'السبت', 'Sunday': 'الحد',
  'Mon': 'الاتنين', 'Tue': 'التلات', 'Wed': 'الأربع', 'Thu': 'الخميس',
  'Fri': 'الجمعة', 'Sat': 'السبت', 'Sun': 'الحد',

  /* months */
  'January': 'يناير', 'February': 'فبراير', 'March': 'مارس', 'April': 'أبريل',
  'May': 'مايو', 'June': 'يونيو', 'July': 'يوليو', 'August': 'أغسطس',
  'September': 'سبتمبر', 'October': 'أكتوبر', 'November': 'نوفمبر', 'December': 'ديسمبر'
};

/* Lines that carry a number or a name inside them. Each pair is [regex, replacement];
   $1, $2 ... are the captured pieces and stay in Latin digits, as they are. */
const AR_PAT = [
  [/^([\d,]+) × ([\d,]+)\. Your own numbers, nothing made up\.$/, '\u2066$1 × $2\u2067. أرقامك الحقيقية، مفيش حاجة متألفة.'],
  [/^Capital: (.+)$/, 'العاصمة: \u2066$1\u2067'],
  [/^Currency: (.+)$/, 'العملة: \u2066$1\u2067'],
  [/^Independent since (.+)$/, 'استقلت سنة \u2066$1\u2067'],
  [/^Area: (.+)$/, 'المساحة: \u2066$1\u2067'],
  [/^Area (.+)$/, 'المساحة \u2066$1\u2067'],
  [/^Population: (.+)$/, 'السكان: \u2066$1\u2067'],
  [/^Population (.+)$/, 'السكان \u2066$1\u2067'],
  [/^(.+) · (\d+)h (\d+)m more · or stop here for today$/, '$1 · $2س $3د كمان · أو خلص هنا للنهاردة'],
  [/^You landed in (.+)$/, 'وصلت $1'],
  [/^Fly on to (.+)$/, 'طِر بعد كده لـ $1'],
  [/^Your reach grew by ([\d,\.]+) km — now ([\d,\.]+) km\.$/, 'مداك كبر $1 كم — بقى $2 كم.'],
  [/^(\d+)h (\d+)m more · or stop here for today$/, '$1س $2د كمان · أو خلص هنا للنهاردة'],
  [/^([\d,\.]+) km beyond your reach$/, '$1 كم بره مداك'],
  [/^([\d,\.]+) km away$/, '$1 كم بعيد'],
  [/^([\d,\.]+) km beyond your reach$/, '$1 كم بره مداك'],
  [/^([\d,\.]+) countries? in reach · ([\d,\.]+) landed$/, '$1 بلد في متناك · $2 وصلتها'],
  [/^([\d,\.]+) COUNTRIES · ([\d,\.]+) KM REACH$/, '$1 بلد · $2 كم مدى'],
  [/^Beyond your reach \((\d+)\)$/, 'أبعد من مداك ($1)'],
  [/^In reach now \((\d+)\)$/, 'تقدر توصل لـ ($1)'],
  [/^Landed \((\d+)\)$/, 'وصلت ($1)'],
  [/^(\d+) running now$/, '$1 شغالين دلوقتي'],
  [/^(\d+) hours?$/, '$1 ساعة'],
  [/^(\d+) min$/, '$1 دقيقة'],
  [/^(\d+)d$/, '$1 يوم'],
  [/^(\d+)h (\d+)m · ([\d,\.]+) km from your start$/, '$1س $2د · $3 كم من مكانك'],
  [/^Best (\d+) · a day counts at (\d+) minutes · one rest day a week is allowed$/,
   'أحسن $1 · اليوم بيتحسب من $2 دقيقة · يوم راحة في الأسبوع مسموح'],
  [/^Closest is (.+), ([\d,\.]+) km further than you can fly today\.$/,
   'أقرب حاجة $1، وبرضه $2 كم أبعد من اللي تقدر تطيره النهاردة.'],
  [/^Daily challenge · (.+) · (\d+)h (\d+)m$/, 'تحدي اليوم · $1 · $2س $3د'],
  [/^(\d+) countries · distance and flight time$/, '$1 بلد · المسافة ووقت الطيران'],
  [/^At least (\d+) characters$/, '$1 حرف على الأقل'],
  [/^Options for (.+)$/, 'خيارات $1'],
  [/^(\d+) km · landed$/, '$1 كم · وصلتها'],
  [/^landed · next stop$/, 'وصلت · المحطة اللي بعدها'],
  [/^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday) (\d+) (January|February|March|April|May|June|July|August|September|October|November|December)$/,
   function (m, d, n, mo){ return AR[d] + ' ' + n + ' ' + AR[mo]; }],
  [/^([\d,\.]+) km beyond your reach$/, '$1 كم بره مداك']
];

function trPattern(s){
  for (let i = 0; i < AR_PAT.length; i++){
    const p = AR_PAT[i];
    const m = s.match(p[0]);
    if (m){
      const rep = p[1];
      if (typeof rep === 'function') return rep.apply(null, m);
      return s.replace(p[0], rep);
    }
  }
  return null;
}

let LANG = (function () {
  try { return localStorage.getItem('rehla.lang') || 'en'; } catch (e) { return 'en'; }
})();

function t(s) {
  if (LANG !== 'ar') return s;
  if (Object.prototype.hasOwnProperty.call(AR, s)) return AR[s];
  const p = trPattern(s);
  return p === null ? s : p;
}

function applyLangToRoot(root) {
  const nodes = (root || document).querySelectorAll('[data-t]');
  for (let i = 0; i < nodes.length; i++) {
    const key = nodes[i].getAttribute('data-t');
    nodes[i].textContent = t(key);
  }
}

/* ---------- the pass that walks a rendered screen ---------- */
/* every string we change keeps its original, so switching back to English puts
   the page exactly as it was instead of leaving Arabic words behind */
const ORIG_TEXT = new Map();
const ORIG_ATTR = new Map();

const SKIP_SEL = '.hbname, .chip, .chips .hchip, [data-noloc], .subj, .vtitle, .ptitle, script, style, textarea';

function trText(node){
  const raw = node.nodeValue;
  if (!raw) return;
  const key = raw.trim();
  if (!key || key.length > 300) return;
  if (LANG !== 'ar') return;
  let out = null;
  if (Object.prototype.hasOwnProperty.call(AR, key)) out = AR[key];
  else out = trPattern(key);
  if (out === null) return;
  if (!ORIG_TEXT.has(node)) ORIG_TEXT.set(node, raw);
  const lead = raw.match(/^\s*/)[0], tail = raw.match(/\s*$/)[0];
  node.nodeValue = lead + out + tail;
}

function trAttrs(el){
  const names = ['placeholder', 'title', 'aria-label', 'alt'];
  for (let i = 0; i < names.length; i++){
    const v = el.getAttribute && el.getAttribute(names[i]);
    if (!v) continue;
    let out = null;
    if (Object.prototype.hasOwnProperty.call(AR, v)) out = AR[v];
    else out = trPattern(v);
    if (out !== null){
      let store = ORIG_ATTR.get(el);
      if (!store){ store = {}; ORIG_ATTR.set(el, store); }
      if (!(names[i] in store)) store[names[i]] = v;
      el.setAttribute(names[i], out);
    }
  }
}

function trHTML(root){
  if (LANG !== 'ar' || !root) return;
  if (root.nodeType === 3){ trText(root); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9) return;
  if (root.nodeType === 1){
    if (root.matches && root.matches(SKIP_SEL)) return;
    trAttrs(root);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: function (n){
      if (n.nodeType === 1 && n.matches && n.matches(SKIP_SEL)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const batch = [];
  while (walker.nextNode()) batch.push(walker.currentNode);
  for (let i = 0; i < batch.length; i++){
    if (batch[i].nodeType === 3) trText(batch[i]);
    else trAttrs(batch[i]);
  }
}

/* dev aid: every visible English string on screen that the dictionary does not cover */
function auditText(root){
  const out = new Set();
  const r = root || document.body;
  const walker = document.createTreeWalker(r, NodeFilter.SHOW_TEXT, {
    acceptNode: function (n){
      const p = n.parentElement;
      if (p && p.matches && p.matches(SKIP_SEL)) return NodeFilter.FILTER_REJECT;
      if (p && /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  while (walker.nextNode()){
    const v = walker.currentNode.nodeValue.trim();
    if (v && /[A-Za-z]{2}/.test(v) && v.length < 300) out.add(v);
  }
  const els = r.querySelectorAll('[placeholder],[title],[aria-label]');
  for (let i = 0; i < els.length; i++){
    ['placeholder','title','aria-label'].forEach(function(a){
      const v = els[i].getAttribute(a);
      if (v && /[A-Za-z]{2}/.test(v)) out.add(a + ': ' + v);
    });
  }
  return Array.from(out);
}

function restoreOriginals(){
  ORIG_TEXT.forEach(function (raw, node){
    try { if (node.isConnected) node.nodeValue = raw; } catch (e) {}
  });
  ORIG_TEXT.clear();
  ORIG_ATTR.forEach(function (store, el){
    try { if (el.isConnected) for (const k in store) el.setAttribute(k, store[k]); } catch (e) {}
  });
  ORIG_ATTR.clear();
}

function setLang(l) {
  if (l !== 'ar') restoreOriginals();
  LANG = (l === 'en') ? 'en' : 'ar';
  try { localStorage.setItem('rehla.lang', LANG); } catch (e) {}
  const h = document.documentElement;
  h.lang = LANG;
  h.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('ar', LANG === 'ar');
  applyLangToRoot(document);
  if (typeof window.rehlaRerender === 'function') window.rehlaRerender();
}

let TR_OBS = null;
function watchTranslations(){
  if (TR_OBS || typeof MutationObserver === 'undefined') return;
  TR_OBS = new MutationObserver(function (records){
    if (LANG !== 'ar') return;
    for (let i = 0; i < records.length; i++){
      const added = records[i].addedNodes;
      for (let j = 0; j < added.length; j++){
        const n = added[j];
        if (n.nodeType === 1 || n.nodeType === 3) trHTML(n);
      }
    }
  });
  TR_OBS.observe(document.body, { childList: true, subtree: true });
}

function bootLang() {
  const h = document.documentElement;
  h.lang = LANG;
  h.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('ar', LANG === 'ar');
  applyLangToRoot(document);
  watchTranslations();
}

window.t = t;
window.setLang = setLang;
window.getLang = function () { return LANG; };
window.bootLang = bootLang;
window.trHTML = trHTML;
window.auditText = auditText;
