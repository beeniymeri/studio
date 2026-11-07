// Interface language. English is the source; the others are applied by translating text nodes, titles, placeholders
// and aria-labels as they appear in the page (including dynamically rendered panels). Albanian (sq) covers the whole
// app (with pattern rules for messages that carry numbers); German, Italian, Turkish and Spanish cover the shell
// (js/ui/locales/*.js) and leave the rest in English. Numbers, sizes and prices follow the language's locale (fmt*).

const SQ = {
  // menus & toolbar
  'File': 'Skedari', 'Edit': 'Ndrysho', 'View': 'Pamja',
  'Start screen…': 'Ekrani fillestar…', 'New kitchen wizard…': 'Magjistari i kuzhinës së re…', 'New empty room…': 'Dhomë e re e zbrazët…', 'New blank project': 'Projekt i ri bosh',
  'Open project…': 'Hap projektin…', 'Save project': 'Ruaj projektin', 'Export 3D model (.glb)': 'Eksporto modelin 3D (.glb)', 'Export view image (.png)': 'Eksporto pamjen si imazh (.png)',
  'Drawings: plan & elevations (PDF)': 'Vizatimet: plani & pamjet ballore (PDF)', 'Reports, cut list & quote': 'Raportet, lista e prerjes & oferta',
  'Undo': 'Zhbëj', 'Redo': 'Ribëj', 'Copy': 'Kopjo', 'Paste': 'Ngjit', 'Duplicate': 'Dyfisho', 'Delete': 'Fshi', 'Select all': 'Zgjidh të gjitha',
  'Make group': 'Krijo grup', 'Explode group': 'Shpërbëj grupin', 'Make unique': 'Bëje unik', 'Save selection to My library': 'Ruaj zgjedhjen te Biblioteka ime',
  'Hide selection': 'Fshih zgjedhjen', 'Show all': 'Shfaq të gjitha',
  '3D view': 'Pamja 3D', 'Plan (top)': 'Plani (nga lart)', 'Front': 'Përpara', 'Right': 'Djathtas', 'Back': 'Prapa', 'Left': 'Majtas', 'Zoom to fit': 'Përshtat në ekran',
  'Parallel projection': 'Projeksion paralel', 'Hide walls facing me': 'Fshih muret përballë meje', 'Realistic': 'Realiste', 'X-ray': 'Rreze X', 'White model': 'Model i bardhë',
  'Textures': 'Teksturat', 'Edges': 'Skajet', 'Shadows': 'Hijet', 'Grid': 'Rrjeta', 'Axes': 'Boshtet',
  'Select': 'Zgjidh', 'Move': 'Lëviz', 'Rotate': 'Rrotullo', 'Paint': 'Ngjyros', 'Board': 'Pllakë', 'Push/Pull': 'Shty/Tërhiq', 'Walls': 'Muret', 'Measure': 'Mat',
  'Drawings': 'Vizatimet', 'Reports': 'Raportet', 'Render': 'Render', 'Quick swap': 'Ndërrim i shpejtë',
  // quick swap
  'Handle': 'Dorezë', 'Metal finish': 'Përfundimi metalik', 'Legs': 'Këmbët', 'Front layout': 'Ndarja e frontit', 'Front colour': 'Ngjyra e fronteve', 'Handleless': 'Pa doreza',
  'Sink 60': 'Lavapjatë 60', 'Sink 80': 'Lavapjatë 80', 'Hob': 'Sipërfaqe gatimi', 'Tap': 'Çezmë', 'Cooker hood': 'Thithëse avulli', 'Oven': 'Furrë', 'Microwave': 'Mikrovalë',
  'Fridge': 'Frigorifer', 'Small appliances': 'Pajisje të vogla', 'Socket': 'Prizë', 'Pendant light': 'Llambë e varur', 'Dining table': 'Tavolinë ngrënieje',
  'Dining chair': 'Karrige ngrënieje', 'Bar stool': 'Stol bari', 'Bar top': 'Sipërfaqe bari', 'Desk': 'Tavolinë pune', 'Bed': 'Shtrat', 'Sofa': 'Divan', 'Rug': 'Qilim',
  'Plant': 'Bimë', 'Fruit bowl': 'Tas frutash', 'Vase': 'Vazo',
  // tabs & library
  'Add': 'Shto', 'Materials': 'Materialet', 'Outliner': 'Struktura', 'Scenes': 'Skenat',
  'Search units, furniture, appliances…': 'Kërko elemente, mobilje, pajisje…', 'Filter…': 'Filtro…',
  'Base units': 'Elemente poshtë', 'Drawer units': 'Elemente me sirtarë', 'Sink & cooking': 'Larje & gatim', 'Corner units': 'Elemente këndi', 'Islands': 'Ishuj',
  'Wall units': 'Elemente muri', 'Tall units': 'Elemente të larta', 'Wardrobes': 'Gardërobë', 'Living & bedroom': 'Ndenje & dhomë gjumi', 'Bathroom': 'Banjo',
  'Boards & panels': 'Pllaka & panele', 'Appliances': 'Pajisje', 'Kitchen': 'Kuzhinë', 'Lighting': 'Ndriçim', 'Furniture': 'Mobilje', 'Decor': 'Dekor', 'Room': 'Dhoma',
  'My library': 'Biblioteka ime', 'Nothing found.': 'Nuk u gjet asgjë.', 'Free board · resizable': 'Pllakë e lirë · përmasa të ndryshueshme',
  'Oven housing 600 + drawer': 'Element furre 600 + sirtar', 'Dishwasher front 600': 'Front pjatalarëse 600', 'Oven tower 600 · oven': 'Kolonë furre 600 · furrë',
  'Oven tower 600 · oven + microwave': 'Kolonë furre 600 · furrë + mikrovalë', 'Fridge housing 600×2100': 'Element frigoriferi 600×2100',
  'Upright panel 720 × 560': 'Panel vertikal 720 × 560', 'Shelf board 800 × 300': 'Raft 800 × 300', 'Top board 1200 × 600': 'Pllakë sipërme 1200 × 600',
  'Filler 50 × 720': 'Mbushës 50 × 720', 'Wall panel 1200 × 600': 'Panel muri 1200 × 600', 'Window': 'Dritare', 'Tall window': 'Dritare e lartë', 'Door': 'Derë', 'Open passage': 'Kalim i hapur',
  // materials tab
  'Kitchen styles': 'Stilet e kuzhinës', 'apply to everything': 'zbatohet për gjithçka', 'pick, then click a surface · Alt+click = only that part': 'zgjidh, pastaj kliko sipërfaqen · Alt+klik = vetëm ajo pjesë',
  '+ Import your own texture (photo)…': '+ Importo teksturën tënde (foto)…', 'My materials': 'Materialet e mia', 'Carcass': 'Trupi', 'Fronts': 'Frontet', 'Backs': 'Shpinat',
  'Worktops': 'Pllakat e punës', 'Glass': 'Xhami', 'Metals': 'Metalet', 'Plastics': 'Plastikat', 'Floors': 'Dyshemetë',
  'Nordic oak': 'Lis nordik', 'Minimal white handleless': 'E bardhë minimale pa doreza', 'Sage & brass': 'Gjelbër sage & tunxh', 'Navy & brass': 'Blu e errët & tunxh',
  'Industrial black': 'E zezë industriale', 'Walnut & black granite': 'Arrë & granit i zi', 'Cashmere modern': 'Kashmir modern', 'Terracotta warm': 'Terrakota e ngrohtë',
  // outliner & scenes
  'Definitions in this model': 'Definicionet në këtë model', 'Purge unused': 'Pastro të papërdorurat', 'Tags': 'Etiketat', 'The model is empty.': 'Modeli është bosh.',
  'Save camera views for presentations and renders.': 'Ruaj pamjet e kamerës për prezantime dhe render.', '+ Save current view': '+ Ruaj pamjen aktuale', 'No scenes yet.': 'Ende pa skena.',
  'Perspective view': 'Pamje perspektive', 'Parallel view': 'Pamje paralele',
  // inspector
  'Nothing selected': 'Asgjë e zgjedhur', 'Click an item in the 3D view, or add one from the library.': 'Kliko një element në pamjen 3D, ose shto një nga biblioteka.',
  'Kitchen wizard': 'Magjistari i kuzhinës', 'Draw walls': 'Vizato muret', 'Add window': 'Shto dritare', 'Ceiling height': 'Lartësia e tavanit', 'New wall thickness': 'Trashësia e murit të ri',
  'Floor': 'Dyshemeja', 'Show walls': 'Shfaq muret', 'Ceiling in renders': 'Tavani në render', 'New rectangular room…': 'Dhomë e re drejtkëndëshe…', 'Shortcuts': 'Shkurtoret',
  'Position': 'Pozicioni', 'Name': 'Emri', '(optional)': '(opsionale)', 'X (red)': 'X (e kuqe)', 'Y (green)': 'Y (e gjelbër)', 'Height Z': 'Lartësia Z', 'Rotation °': 'Rrotullimi °',
  'Hidden': 'I fshehur', 'Locked': 'I bllokuar', 'Move & arrange': 'Lëviz & rendit', 'Step (mm)': 'Hapi (mm)', 'Gap for copies': 'Hapësira mes kopjeve',
  '🧲 Snap': '🧲 Ngjit', '⇤ Copy': '⇤ Kopjo', 'Copy ⇥': 'Kopjo ⇥', 'Copy ⤒': 'Kopjo ⤒', 'Open/close': 'Hap/mbyll',
  'Size': 'Përmasat', 'Type': 'Lloji', 'Width': 'Gjerësia', 'Height': 'Lartësia', 'Depth': 'Thellësia', 'Legs / plinth': 'Këmbët / bazamenti', 'Look': 'Pamja e jashtme',
  'Handle finish': 'Përfundimi i dorezës', 'Handleless (channel)': 'Pa doreza (kanal)', 'Channel': 'Kanali', 'LED strip underneath': 'Shirit LED poshtë',
  'Fronts (bottom → top)': 'Frontet (poshtë → lart)', 'Kind': 'Lloji', 'Count': 'Numri', 'No fronts — open shelving.': 'Pa fronte — rafte të hapura.',
  '+ Door': '+ Derë', '+ Drawer': '+ Sirtar', '+ Appliance': '+ Pajisje', 'Single door opens': 'Dera e vetme hapet', 'Hinged left': 'Mentesha majtas', 'Hinged right': 'Mentesha djathtas',
  'Gap between fronts': 'Hapësira mes fronteve', 'Side gap': 'Hapësira anësore', 'Top gap': 'Hapësira sipër', 'Blind part': 'Pjesa e verbër', 'Blind side': 'Ana e verbër',
  'Second arm length': 'Gjatësia e krahut të dytë', 'Corner side': 'Ana e këndit', 'Right corner': 'Kënd djathtas', 'Left corner': 'Kënd majtas',
  'Construction': 'Konstruksioni', 'Board thickness': 'Trashësia e pllakës', 'Front thickness': 'Trashësia e frontit', 'Back thickness': 'Trashësia e shpinës', 'Rail depth': 'Thellësia e shinës lidhëse',
  'Bottom': 'Fundi', 'Top': 'Sipër', 'Top position': 'Pozicioni i kapakut', 'Back panel': 'Paneli i pasmë', 'Shelves': 'Raftet', 'Dividers': 'Ndarëset', 'Kickboard': 'Bazamenti',
  'Hanging rail': 'Shufra e varjes', 'End panel left': 'Panel fundor majtas', 'End panel right': 'Panel fundor djathtas', 'Back material': 'Materiali i shpinës',
  'Carcass edging': 'Kantimi i trupit', 'Front edging': 'Kantimi i fronteve', 'Hardware': 'Aksesorët', 'Hinges': 'Menteshat', 'Drawer runners': 'Rrëshqitëset e sirtarëve', 'Lift-up fitting': 'Mekanizmi ngritës',
  'Drawer': 'Sirtar', 'Glass door': 'Derë xhami', 'Lift-up': 'Me ngritje', 'Appliance': 'Pajisje', 'None': 'Asnjë', 'No handle': 'Pa dorezë',
  'Under the sides': 'Nën anësoret', 'Between the sides': 'Mes anësoreve', 'Two rails': 'Dy shina lidhëse', 'Full top': 'Kapak i plotë', 'Over the sides': 'Mbi anësoret',
  'Nailed on': 'E gozhduar', 'In a groove': 'Në kanal', 'Edit parts': 'Ndrysho pjesët', '◀ Previous': '◀ Para', 'Next ▶': 'Tjetri ▶', 'Variant': 'Varianti',
  'Explode': 'Shpërbëj', '⭐ Save to My library': '⭐ Ruaj te Biblioteka ime', 'Group name': 'Emri i grupit', 'Worktop': 'Pllakë pune', 'Length': 'Gjatësia', 'Thickness': 'Trashësia',
  'Upstand height': 'Lartësia e ngritjes', 'Material': 'Materiali', 'Edging': 'Kantimi', 'Part name': 'Emri i pjesës', 'Width (X)': 'Gjerësia (X)', 'Depth (Y)': 'Thellësia (Y)', 'Height (Z)': 'Lartësia (Z)',
  'Wall': 'Mur', 'Finish': 'Përfundimi', 'Start X': 'Fillimi X', 'Start Y': 'Fillimi Y', 'End X': 'Fundi X', 'End Y': 'Fundi Y', 'Flip side': 'Ktheje anën', '+ Window': '+ Dritare',
  'Delete wall': 'Fshi murin', 'Opening': 'Hapja', 'Sill height': 'Lartësia e parvazit', 'From wall start': 'Nga fillimi i murit', 'In a wall': 'Në një mur',
  'Align (to the first selected)': 'Rreshto (sipas të parit)', 'Centre X': 'Qendra X', 'Centre Y': 'Qendra Y', 'Line up side by side →': 'Rreshto krah për krah →',
  'Worktop over selection': 'Pllakë pune mbi zgjedhjen', 'Material for this part only': 'Material vetëm për këtë pjesë', '— as the unit —': '— si elementi —',
  'Part': 'Pjesa', 'Code': 'Kodi', 'No part selected.': 'Asnjë pjesë e zgjedhur.', 'Click a part to inspect it. Esc to finish.': 'Kliko një pjesë për ta parë. Esc për të mbaruar.',
  // render
  'Photoreal render': 'Render fotorealist', 'Path-traced lighting · orbit freely, it refines when you stop': 'Ndriçim me gjurmim rrezesh · rrotulloje lirshëm, përmirësohet kur ndalon',
  'Sunny day': 'Ditë me diell', 'Overcast': 'Vranët', 'Golden hour': 'Ora e artë', 'Studio': 'Studio', 'Evening (lights on)': 'Mbrëmje (dritat ndezur)',
  'Sun direction °': 'Drejtimi i diellit °', 'Sun height °': 'Lartësia e diellit °', 'Exposure': 'Ekspozimi', 'Interior lights': 'Dritat e brendshme',
  'Under-cabinet LEDs': 'LED nën elementet e murit', 'Pendant lights': 'Llamba të varura', 'Ceiling panels': 'Panele tavani', 'Quality': 'Cilësia',
  'Draft': 'Skicë', 'Good': 'Mirë', 'High': 'E lartë', 'Final': 'Përfundimtare', 'Resolution ×': 'Rezolucioni ×', 'Camera': 'Kamera',
  'Depth of field (aperture mm)': 'Thellësia e fushës (hapja mm)', '🎯 Click to focus': '🎯 Kliko për fokus', 'Save view as scene': 'Ruaj pamjen si skenë',
  'Save image': 'Ruaj imazhin', 'Exit render': 'Dil nga render', 'Loading the path tracer…': 'Po ngarkohet motori i renderit…', 'Compiling shaders…': 'Po përgatiten shader-at…',
  'Preparing scene for path tracing…': 'Po përgatitet skena…',
  'Engine': 'Motori', 'Classic': 'Klasik', 'Starting PROFIN Render…': 'Po niset PROFIN Render…',
  'PROFIN Render needs WebGPU (a recent Chrome or Edge).': 'PROFIN Render kërkon WebGPU (Chrome ose Edge i ri).',
  'GPU reset: PROFIN Render stopped, switching to the classic engine…': 'GPU u rinis: PROFIN Render ndaloi, po kalohet te motori klasik…',
  'PROFIN Render could not prepare the scene, switching to the classic engine…': 'PROFIN Render nuk e përgatiti dot skenën, po kalohet te motori klasik…',
  // status & dialogs
  'Measurements': 'Matjet', 'Ready.': 'Gati.', 'Cancel': 'Anulo', 'Kitchen project': 'Projekt kuzhine',
  'Plan kitchens and furniture in 3D, then render them photo-realistically.': 'Planifiko kuzhina dhe mobilje në 3D, pastaj bëji render fotorealist.',
  'New kitchen': 'Kuzhinë e re', 'Answer a few questions and get a complete kitchen in seconds.': 'Përgjigju disa pyetjeve dhe merr një kuzhinë të plotë për pak sekonda.',
  'Empty room': 'Dhomë e zbrazët', 'Start from a rectangular room and add units yourself.': 'Fillo nga një dhomë drejtkëndëshe dhe shto elementet vetë.',
  'Blank workspace for wardrobes, TV units, desks and custom pieces.': 'Hapësirë bosh për gardërobë, komodina TV, tavolina dhe mobilje me porosi.',
  'Open project': 'Hap projektin', 'Load a saved .json project file.': 'Ngarko një projekt të ruajtur (.json).', 'Continue': 'Vazhdo', 'Back to your last project in this browser.': 'Kthehu te projekti yt i fundit në këtë shfletues.',
  '1 · Layout': '1 · Forma', '2 · Room': '2 · Dhoma', '3 · Style': '3 · Stili', 'Straight': 'Drejt', 'L-shape': 'Në formë L', 'U-shape': 'Në formë U', 'Galley': 'Dy rreshta',
  'Straight + island': 'Drejt + ishull', 'L-shape + island': 'L + ishull', 'Back wall length (mm)': 'Gjatësia e murit të pasmë (mm)', 'Side wall length (mm)': 'Gjatësia e murit anësor (mm)',
  'Ceiling height (mm)': 'Lartësia e tavanit (mm)', '720 mm high': '720 mm të larta', '900 mm high': '900 mm të larta', 'Fridge + oven tower': 'Frigorifer + kolonë furre', 'Create kitchen': 'Krijo kuzhinën',
  'New room': 'Dhomë e re', 'Width (mm)': 'Gjerësia (mm)', 'Depth (mm)': 'Thellësia (mm)', 'Height (mm)': 'Lartësia (mm)', 'Wall thickness': 'Trashësia e murit', 'Create room': 'Krijo dhomën',
  'Import texture': 'Importo teksturë', 'Use as': 'Përdore si', 'The photo shows (mm across)': 'Fotoja mbulon (mm gjerësi)', 'Surface': 'Sipërfaqja', 'Matt': 'Mat', 'Satin': 'Saten', 'Gloss': 'Me shkëlqim',
  'Board thickness (mm)': 'Trashësia e pllakës (mm)', 'Add material': 'Shto materialin', 'Walls and floors take paints or floor finishes.': 'Muret dhe dyshemetë marrin bojëra ose dysheme.',
  // drawings & reports
  'Print / Save as PDF': 'Printo / Ruaj si PDF', 'Download SVG': 'Shkarko SVG', 'Floor plan': 'Plani i dyshemesë',
  'All dimensions in mm · check on site before production': 'Të gjitha përmasat në mm · kontrollo në vend para prodhimit',
  'Summary': 'Përmbledhje', 'Cut list': 'Lista e prerjes', 'Sheet layout': 'Shpërndarja në pllaka', 'Quote': 'Oferta', 'Cut list CSV': 'Lista e prerjes CSV', 'Hardware CSV': 'Aksesorët CSV', 'Print': 'Printo',
  'Units, worktops & boards': 'Elemente, pllaka pune & pllaka', 'Panels to cut': 'Panele për prerje', 'Board area': 'Sipërfaqja e pllakave', 'Edge banding': 'Kantimi', 'Hardware pieces': 'Copë aksesorësh',
  'Materials & hardware': 'Materiale & aksesorë', 'Labour, assembly & installation': 'Puna, montimi & instalimi', 'VAT': 'TVSH', 'Total': 'Totali',
};

// material & finish names
Object.assign(SQ, {
  'HDRI clear sky': 'HDRI qiell i kthjellët', 'HDRI cloudy': 'HDRI me re', 'HDRI dusk': 'HDRI muzg', 'HDRI photo studio': 'HDRI studio fotografike',
  'Sky rotation °': 'Rrotullimi i qiellit °', 'Ceiling lights': 'Dritat e tavanit', 'Ceiling light type': 'Lloji i dritave të tavanit',
  // render lighting (PROFIN Render sun & sky, light beams)
  'Night': 'Natë', 'Sun position': 'Pozicioni i diellit', 'Direction & height': 'Drejtimi & lartësia', 'Date & time': 'Data & ora',
  'Month': 'Muaji', 'Time of day (h)': 'Ora e ditës (h)', 'Latitude °': 'Gjerësia gjeografike °', 'North direction °': 'Drejtimi i veriut °',
  'Haze': 'Mjegullira', 'Clouds': 'Retë', 'Downlight beam': 'Rrezja e spoteve', 'Narrow spot (25°)': 'Spot i ngushtë (25°)',
  'Downlight (45°)': 'Spot (45°)', 'Wide flood (70°)': 'Dritë e gjerë (70°)', 'Wall-washer': 'Ndriçues muri',
  'Jan': 'Jan', 'Feb': 'Shk', 'Mar': 'Mar', 'Apr': 'Pri', 'May': 'Maj', 'Jun': 'Qer', 'Jul': 'Kor', 'Aug': 'Gsh', 'Sep': 'Sht', 'Oct': 'Tet', 'Nov': 'Nën', 'Dec': 'Dhj',
  'Recessed downlights': 'Spote të futura', 'Soft panels': 'Panele të buta', 'Quality & output': 'Cilësia & dalja', 'Output size': 'Madhësia e imazhit',
  'Viewport': 'Sipas ekranit', 'Denoiser': 'Heqës i zhurmës', 'Tools': 'Mjetet', 'No tools yet': 'Ende pa mjete',
  'Board': 'Pllakë', 'Drawings': 'Vizatimet', 'Print / Save as PDF': 'Printo / Ruaj si PDF',
  'Base unit': 'Element poshtë', 'Drawer unit': 'Element me sirtarë', 'Sink unit': 'Element lavapjate', 'Oven housing (base)': 'Element furre (poshtë)',
  'Blind corner unit': 'Element këndi i verbër', 'L-corner unit (folding doors)': 'Kënd L (dyer të palosshme)', 'Open shelving': 'Rafte të hapura',
  'Island unit': 'Element ishulli', 'Wall unit': 'Element muri', 'Tall unit': 'Element i lartë', 'Wardrobe': 'Gardërobë',
  'Tip: type': 'Këshillë: shkruaj', 'in Measurements (bottom right).': 'te Matjet (poshtë djathtas).',
  'Ready. Click to select · drag to orbit · double-click a unit to edit its parts.': 'Gati. Kliko për të zgjedhur · tërhiq për ta rrotulluar pamjen · dy-klik mbi element për të ndryshuar pjesët.',
  'Undone': 'U zhbë', 'Redone': 'U ribë', 'Nothing to undo': 'Asgjë për të zhbërë', 'Nothing to redo': 'Asgjë për të ribërë',
  'Render finished — Save image to download it.': 'Renderi mbaroi — Ruaj imazhin për ta shkarkuar.', 'Exit the render first to edit the model.': 'Dil nga renderi për të ndryshuar modelin.',
  'Rendering — orbit, pan and zoom freely; the image refines when you stop. Esc to exit.': 'Po renderohet — rrotullo, lëviz dhe zmadho lirshëm; imazhi përmirësohet kur ndalon. Esc për të dalë.',
  'Kitchen & furniture planner': 'Planifikues kuzhinash & mobiljesh',
  'White melamine': 'Melaminë e bardhë', 'Light grey melamine': 'Melaminë gri e çelët', 'Anthracite melamine': 'Melaminë antracit', 'Natural oak melamine': 'Melaminë lis natyral',
  'Walnut melamine': 'Melaminë arre', 'Drawer board 16 mm': 'Pllakë sirtari 16 mm', 'Matt white': 'E bardhë mat', 'Gloss white lacquer': 'Llak i bardhë me shkëlqim',
  'Cashmere matt': 'Kashmir mat', 'Sage green matt': 'Gjelbër sage mat', 'Olive green': 'Gjelbër ulliri', 'Navy blue': 'Blu e errët', 'Terracotta': 'Terrakota', 'Stone grey': 'Gri guri',
  'Matt black': 'E zezë mat', 'Natural oak veneer': 'Rimeso lisi natyral', 'Smoked oak veneer': 'Rimeso lisi i tymosur', 'Walnut veneer': 'Rimeso arre',
  'Super-matt anti-fingerprint grey': 'Gri super-mat kundër gjurmëve', 'White HDF 4 mm': 'HDF e bardhë 4 mm', 'Anthracite HDF 4 mm': 'HDF antracit 4 mm',
  'White quartz': 'Kuarc i bardhë', 'Calacatta marble': 'Mermer Calacatta', 'Black granite': 'Granit i zi', 'Solid oak': 'Lis masiv', 'Concrete look': 'Pamje betoni', 'Light terrazzo': 'Terrazzo e çelët',
  'Clear glass': 'Xham transparent', 'Frosted glass': 'Xham mat', 'Smoked glass': 'Xham i tymosur', 'Bronze glass': 'Xham bronz',
  'Brushed stainless': 'Inoks i krehur', 'Matt black metal': 'Metal i zi mat', 'Polished chrome': 'Krom i lëmuar', 'Brushed brass': 'Tunxh i krehur', 'Dark bronze': 'Bronz i errët',
  'Natural aluminium': 'Alumin natyral', 'Copper': 'Bakër', 'Black plastic': 'Plastikë e zezë', 'White plastic': 'Plastikë e bardhë',
  'Warm white paint': 'Bojë e bardhë e ngrohtë', 'Greige paint': 'Bojë greige', 'Pale sage paint': 'Bojë sage e zbehtë', 'Dusty blue paint': 'Bojë blu e pluhurt', 'Charcoal paint': 'Bojë qymyr',
  'White wall tiles': 'Pllaka muri të bardha', 'Oak parquet': 'Parket lisi', 'Dark oak parquet': 'Parket lisi i errët', 'Light stone tiles': 'Pllaka guri të çela',
  'Grey tiles': 'Pllaka gri', 'Polished concrete': 'Beton i lëmuar', 'Ceiling white': 'E bardhë tavani', 'Window frame': 'Kornizë dritareje', 'Interior door': 'Derë e brendshme',
});

// render: LightMix, camera & look, render elements (js/render/ui.js)
Object.assign(SQ, {
  'Instant — changes need no re-render.': 'Menjëherë — ndryshimet nuk kërkojnë render të ri.',
  'Sky': 'Qielli', 'Sun': 'Dielli', 'LED strips': 'Shirita LED', 'Pendants & lamps': 'Llamba të varura & abazhurë', 'Appliances & screens': 'Pajisje & ekrane', 'Other': 'Të tjera',
  'Daylight only': 'Vetëm drita e ditës', 'Evening': 'Mbrëmje', 'All lights': 'Të gjitha dritat', 'Reset': 'Rivendos',
  'Intensity 0–5×': 'Intensiteti 0–5×', 'Colour temperature': 'Temperatura e ngjyrës', 'Light colour': 'Ngjyra e dritës', 'neutral': 'neutrale',
  'Camera & look': 'Kamera & pamja', 'Natural': 'Natyrale', 'Bright & airy': 'E ndritshme & e ajrosur', 'Warm & cosy': 'E ngrohtë & komode', 'Crisp contrast': 'Kontrast i mprehtë',
  'Exposure (EV)': 'Ekspozimi (EV)', 'Auto exposure': 'Ekspozim automatik', 'Auto white balance': 'Balancë e bardhë automatike', 'White balance': 'Balanca e së bardhës',
  'Tone mapping': 'Harta e toneve', 'AgX (natural)': 'AgX (natyrale)', 'Filmic (ACES)': 'Filmike (ACES)', 'Neutral': 'Neutrale',
  'Contrast': 'Kontrasti', 'Saturation': 'Ngopja e ngjyrave', 'Highlight compression': 'Zbutja e dritave të forta', 'Glare': 'Shkëlqimi i dritave', 'Vignette': 'Vinjeta', 'Reset look': 'Rivendos pamjen',
  'Export render elements': 'Eksporto elementet e renderit', 'Preparing render elements…': 'Po përgatiten elementet e renderit…',
  'Beauty, each light group, albedo, normal, depth, noisy vs denoised (PNG)': 'Imazhi, çdo grup dritash, albedo, normalet, thellësia, me dhe pa zhurmë (PNG)',
});

// shell: top bar, rail, tool dock, view controls, command palette, start screen, shortcut sheet (js/ui/shell.js)
Object.assign(SQ, {
  'Tools': 'Mjetet', 'Search tools, units, materials…': 'Kërko mjete, elemente, materiale…', 'Search tools, units, materials and commands': 'Kërko mjete, elemente, materiale dhe komanda',
  'Search tools, units, materials, commands…': 'Kërko mjete, elemente, materiale, komanda…', 'Autosaved': 'Ruhet vetë', 'Changes are saved in this browser automatically': 'Ndryshimet ruhen vetvetiu në këtë shfletues',
  'Project, client & offer': 'Projekti, klienti & oferta', 'Kitchen project': 'Projekt kuzhine', 'Project name': 'Emri i projektit', 'Light / dark theme': 'Temë e çelët / e errët',
  '2D plan and elevations with dimensions': 'Plani 2D dhe pamjet ballore me përmasa', 'Cut list, hardware, nesting, quote': 'Lista e prerjes, aksesorët, shtrirja, oferta', 'Photoreal render': 'Render fotorealist',
  'Add units, furniture and appliances': 'Shto elemente, mobilje dhe pajisje', 'Styles, materials and paint': 'Stilet, materialet dhe ngjyrosja', 'Everything in the model': 'Gjithçka në model', 'Saved camera views': 'Pamjet e ruajtura të kamerës',
  'Collapse the panel': 'Mbyll panelin', 'Collapse the inspector': 'Mbyll inspektorin', 'Show the inspector': 'Shfaq inspektorin', 'Inspector': 'Inspektori', 'Drag to resize': 'Tërhiq për ta zmadhuar',
  'Library panel': 'Paneli i bibliotekës', 'Inspector panel': 'Paneli i inspektorit', 'Keyboard shortcuts': 'Shkurtoret e tastierës', 'Display options': 'Opsionet e shfaqjes', 'Projection': 'Projeksioni', 'Style': 'Stili', 'Show': 'Shfaq',
  'Doors': 'Dyert', 'Open / close doors': 'Hap / mbyll dyert', 'Worktop over selection': 'Pllakë pune mbi zgjedhjen', 'Draw a board: corner, corner, then height': 'Vizato pllakë: kënd, kënd, pastaj lartësia',
  'Push/Pull a face to resize': 'Shty/Tërhiq një faqe për ta ripërmasuar', 'Draw walls': 'Vizato muret', 'Type a length while drawing, or W,H,D for the selected item, then Enter': 'Shkruaj një gjatësi gjatë vizatimit, ose Gj,L,Th për elementin e zgjedhur, pastaj Enter',
  'Type a length while drawing, W,H,D for the selected item, or a distance, angle or size right after a move, rotate or push/pull — then Enter': 'Shkruaj një gjatësi gjatë vizatimit, Gj,L,Th për elementin e zgjedhur, ose një distancë, kënd a përmasë menjëherë pas lëvizjes, rrotullimit ose shtyrjes — pastaj Enter',
  'Price': 'Çmimi', 'Breakdown': 'Zbërthimi', 'Price breakdown': 'Zbërthimi i çmimit', 'Margin': 'Marzha', 'Price book…': 'Çmimorja…', 'Price book': 'Çmimorja',
  'Board prices per m², edging, hardware per code, labour per unit type, margin and VAT': 'Çmimet e pllakave për m², kantimi, aksesorët sipas kodit, puna sipas llojit të elementit, marzha dhe TVSH',
  'Boards (per m²) and edging': 'Pllakat (për m²) dhe kantimi', 'Hardware (per piece)': 'Aksesorët (për copë)', 'Per code': 'Sipas kodit', 'overrides the category; leave empty to use it': 'zëvendëson kategorinë; lëre bosh për ta përdorur atë',
  'Labour, margin, VAT': 'Puna, marzha, TVSH', 'Labour per unit': 'Puna për element', 'added to the % above': 'shtohet mbi % e mësipërme', 'Open the quote': 'Hap ofertën', 'This project, incl. VAT': 'Ky projekt, me TVSH',
  "Use today's prices": 'Përdor çmimet e sotme', 'Live price — click for the quote': 'Çmimi i drejtpërdrejtë — kliko për ofertën', 'Currency': 'Monedha', 'Edge banding (per m)': 'Kantimi (për m)',
  'Labour (% of materials)': 'Puna (% e materialeve)', 'Margin (%)': 'Marzha (%)', 'VAT (%)': 'TVSH (%)', 'Item': 'Artikulli', 'In project': 'Në projekt',
  'Hinge': 'Mentesë', 'Drawer runner (pair)': 'Udhëzues sirtari (çift)', 'Leg / clip': 'Këmbë / kapëse', 'LED strip (m)': 'Shirit LED (m)', 'Handleless channel (m)': 'Kanal pa doreza (m)', 'Small hardware': 'Aksesorë të vegjël',
  'Corner unit': 'Element këndi', 'Other unit': 'Element tjetër',
  'Not priced: appliances, sinks and decor are client-supplied.': 'Pa çmim: pajisjet, lavapjatat dhe dekori i sjell klienti.', 'Price lock': 'Bllokimi i çmimeve', "This project now uses today's price book.": 'Ky projekt tani përdor çmimoren e sotme.',
  'The company price book: every project not yet sent is priced with it. Changes show at once in the status bar.': 'Çmimorja e kompanisë: çdo projekt ende i padërguar llogaritet me të. Ndryshimet shfaqen menjëherë në shiritin e gjendjes.',
  'Plants & bowls': 'Bimët & tasat', 'Real 3D models (internet)': 'Modele 3D reale (internet)', 'Simple shapes': 'Forma të thjeshta', 'Shadow gap': 'Hapësira e hijes',
  'Inference': 'Përafrimi', 'Plan beside 3D': 'Plani pranë 3D', 'drag the blue line to lift the wall units · the orange line sets the splashback · drag a grip to change a width': 'tërhiq vijën blu për të ngritur elementet e murit · vija portokalli cakton mbrojtësen e murit · tërhiq një kapëse për të ndryshuar gjerësinë', 'An editable plan beside the 3D view (Shift P)': 'Një plan i ndryshueshëm pranë pamjes 3D (Shift P)', 'Plan': 'Plani',
  'drag units and walls · double-click a wall for a window': 'tërhiq elementet dhe muret · klik i dyfishtë mbi mur për dritare', 'Fit the plan (F with the pointer over it)': 'Përshtat planin (F me treguesin mbi të)', 'Close the plan (Shift P)': 'Mbyll planin (Shift P)',
  'Window added — change it to a door or resize it on the right.': 'U shtua dritarja — ktheje në derë ose ndrysho përmasat djathtas.', 'Keep the inference showing': 'Mbaj përafrimin që shfaqet', 'Corners click onto endpoints, midpoints and edge lines while placing, moving and drawing walls (Shift locks)': 'Këndet kapen te pikat fundore, mesoret dhe vazhdimet e skajeve gjatë vendosjes, lëvizjes dhe vizatimit të mureve (Shift e bllokon)',
  'Inference on: corners click onto endpoints, midpoints and edge lines.': 'Përafrimi u ndez: këndet kapen te pikat fundore, mesoret dhe vazhdimet e skajeve.', 'Inference off: only the magnetic snap.': 'Përafrimi u fik: vetëm kapja magnetike.',
  'Type a number in mm (or an angle in degrees for Rotate).': 'Shkruaj një numër në mm (ose një kënd në gradë për Rrotullimin).', 'Type the new size in mm, e.g. 600': 'Shkruaj përmasën e re në mm, p.sh. 600',
  'Quick add': 'Shtim i shpejtë', 'All categories': 'Të gjitha kategoritë', 'Find a category…': 'Gjej një kategori…', 'Kitchen & furniture': 'Kuzhina & mobilje', 'Series': 'Seritë', 'Classic series': 'Seria klasike', 'Mine': 'Të miat',
  'Scene': 'Skena', 'Selection': 'Zgjedhja', 'Edit parts': 'Ndrysho pjesët', 'units': 'elemente', 'items': 'objekte', 'selected': 'të zgjedhura',
  'Start your project': 'Fillo projektin', 'Generate a complete kitchen in seconds, draw a room, or build furniture board by board.': 'Krijo një kuzhinë të plotë në sekonda, vizato një dhomë, ose ndërto mobilje pllakë pas pllake.',
  'New kitchen': 'Kuzhinë e re', 'Empty room': 'Dhomë e zbrazët', 'Open…': 'Hap…', 'Continue': 'Vazhdo', 'Furniture': 'Mobilje', 'Open project': 'Hap projektin', 'Close': 'Mbyll',
  'Back to your last project in this browser.': 'Kthehu te projekti i fundit në këtë shfletues.', 'Answer a few questions and get a complete kitchen in seconds.': 'Përgjigju disa pyetjeve dhe merr një kuzhinë të plotë në sekonda.',
  'Start from a rectangular room and add units yourself.': 'Nis nga një dhomë drejtkëndëshe dhe shto vetë elementet.', 'Blank workspace for wardrobes, TV units, desks and custom pieces.': 'Hapësirë bosh për gardëroba, komoda TV, tavolina dhe mobilje me porosi.',
  'Load a saved .json project file.': 'Ngarko një projekt të ruajtur .json.', 'Plan kitchens and furniture in 3D, then render them photo-realistically.': 'Planifiko kuzhina dhe mobilje në 3D, pastaj bëji render fotorealist.',
  'search tools, units and materials': 'kërko mjete, elemente dhe materiale', 'keyboard shortcuts': 'shkurtoret e tastierës', 'Your work autosaves in this browser.': 'Puna jote ruhet vetë në këtë shfletues.',
  'Layout': 'Ndarja', 'Everything can be changed afterwards': 'Gjithçka mund të ndryshohet më pas', 'Sizes in mm': 'Përmasat në mm', 'Fronts · worktop · carcass · floor': 'Frontet · pllaka e punës · trupi · dyshemeja',
  'No tools yet': 'Ende pa mjete', 'All tools…': 'Të gjitha mjetet…', 'tools from feature modules · press': 'mjete nga modulet · shtyp', 'to search them all': 'për t’i kërkuar të gjitha',
  'Model': 'Modeli', 'Project': 'Projekti', 'Place several copies': 'Vendos disa kopje', 'Edit the parts of a unit': 'Ndrysho pjesët e një elementi', 'Nudge the selection': 'Zhvendos zgjedhjen pak', 'Nudge up / down': 'Zhvendos lart / poshtë',
  'Nudge ×10': 'Zhvendos ×10', '3D, plan, front, right, back, left': '3D, plan, përpara, djathtas, prapa, majtas', 'Orbit': 'Rrotullo pamjen', 'Pan': 'Zhvendos pamjen', 'Zoom': 'Zmadho',
  'Undo / redo': 'Zhbëj / ribëj', 'Copy / paste': 'Kopjo / ngjit', 'Cancel · exit render · deselect': 'Anulo · dil nga render · hiq zgjedhjen', 'This sheet': 'Kjo fletë', 'Rotate while placing': 'Rrotullo gjatë vendosjes',
  'choose': 'zgjidh', 'run': 'ekzekuto', 'close': 'mbyll', 'Add to the scene': 'Shto në skenë', 'Styles': 'Stilet', 'Apply this style to the whole kitchen': 'Zbato këtë stil në gjithë kuzhinën', 'Go to this saved view': 'Shko te kjo pamje e ruajtur', 'paint': 'ngjyros',
  'Make the texture seamless': 'Bëje teksturën pa bashkime', 'Close (Esc)': 'Mbyll (Esc)',
  'Walk through': 'Ec nëpër', 'Walk through at eye height': 'Ec nëpër në lartësinë e syve', 'Leave the walk': 'Dil nga ecja', 'Zoom to selection': 'Zmadho te zgjedhja', 'Click a face to look from that side': 'Kliko një faqe për ta parë nga ajo anë',
  'Walk: W A S D or arrows move · drag to look · Q / E up and down · Shift runs · Esc leaves': 'Ecje: W A S D ose shigjetat lëvizin · tërhiq për të parë · Q / E lart e poshtë · Shift vrapon · Esc del',
  'Walking at eye height. Drag to look around, W A S D to move, Esc to leave.': 'Po ecën në lartësinë e syve. Tërhiq për të parë përreth, W A S D për të lëvizur, Esc për të dalë.',
  'Walk through (W A S D, drag to look)': 'Ec nëpër (W A S D, tërhiq për të parë)', 'Box select (Shift adds)': 'Zgjedhje me kuti (Shift shton)', 'Context menu': 'Menyja e djathtë', 'Ctrl+drag': 'Ctrl+tërhiq', 'Right-click': 'Klik i djathtë',
  'Duplicate': 'Dyfisho', 'Edit parts': 'Ndrysho pjesët', 'Open / close doors': 'Hap / mbyll dyert', 'Save to My library': 'Ruaj te Biblioteka ime', 'Hide': 'Fshih', 'Opening': 'Hapja', 'Paste': 'Ngjit', 'Front': 'Përpara', 'Back': 'Prapa', 'Right': 'Djathtas', 'Left': 'Majtas', 'Top': 'Sipër',
  'Mirror / flip…': 'Pasqyro / kthe…',
  'Version history…': 'Historiku i versioneve…', 'Version history': 'Historiku i versioneve', 'Save a version…': 'Ruaj një version…', 'Save a version now…': 'Ruaj një version tani…', 'Download the project file': 'Shkarko skedarin e projektit',
  'Versions are saved in this browser automatically a few minutes after you change something, and whenever you save one yourself. Restoring keeps a "Before restore" version.': 'Versionet ruhen vetvetiu në këtë shfletues disa minuta pasi ndryshon diçka, dhe sa herë që ruan një vetë. Rikthimi mban një version "Para rikthimit".',
  'Automatic': 'Automatik', 'Saved version': 'Version i ruajtur', 'Restore': 'Rikthe', 'No versions yet': 'Ende pa versione', 'They appear here as you work.': 'Shfaqen këtu ndërsa punon.', 'Version saved.': 'Versioni u ruajt.', 'Name for this version': 'Emri i këtij versioni',
  'Undo history…': 'Historiku i zhbërjes…', 'Undo history': 'Historiku i zhbërjes', 'Click a step to undo back to it (or redo forward to it). Each step is one change: a move, a swap, a resize…': 'Kliko një hap për t’u kthyer te ai (ose për të ribërë deri te ai). Çdo hap është një ndryshim: një lëvizje, një ndërrim, një ripërmasim…',
  'Redo': 'Ribëj', 'Done so far (newest first)': 'Të bëra deri tani (më të rejat në krye)', 'Nothing to undo.': 'Asgjë për të zhbërë.',
  'Show me around…': 'Më trego përreth…', 'Skip': 'Kapërce', 'Next': 'Tjetra', 'Done': 'Gati', 'Tools': 'Mjetet', 'Library': 'Biblioteka', 'Search everything': 'Kërko gjithçka',
  'Select, move, rotate and paint; draw boards, walls and measure. Hover a button for its shortcut.': 'Zgjidh, lëviz, rrotullo dhe ngjyros; vizato pllaka, mure dhe mat. Mbaj miun mbi një buton për shkurtoren.',
  'Add units, appliances and furniture, pick materials, see everything in the model, save camera views. Drag an item straight into the scene.': 'Shto elemente, pajisje dhe mobilje, zgjidh materiale, shiko gjithçka në model, ruaj pamje kamere. Tërhiq një element drejt në skenë.',
  'Click anything and its sizes, fronts, materials and hardware appear here. Press ] to keep it open.': 'Kliko çfarëdo dhe përmasat, frontet, materialet dhe aksesorët shfaqen këtu. Shtyp ] për ta mbajtur hapur.',
  'Ctrl K finds tools, units, materials and commands. Right-click in the scene for the actions that apply.': 'Ctrl K gjen mjete, elemente, materiale dhe komanda. Klik i djathtë në skenë për veprimet që vlejnë.',
  'A photoreal picture with real lighting. Walk through with V, and use the cube at the bottom right to look from any side.': 'Një foto fotorealiste me ndriçim real. Ec nëpër me V, dhe përdor kubin poshtë djathtas për ta parë nga çdo anë.',
  'Photographic textures': 'Tekstura fotografike', 'Poly Haven, CC0': 'Poly Haven, CC0', 'Real wood, stone, concrete, tiles and fabric from Poly Haven (CC0), downloaded when a finish is used. Needs internet.': 'Dru, gur, beton, pllaka dhe pëlhurë reale nga Poly Haven (CC0), shkarkohen kur përdoret një përfundim. Kërkon internet.',
  'Photographic textures on: they download as finishes are used.': 'Teksturat fotografike u ndezën: shkarkohen ndërsa përdoren përfundimet.', 'Photographic textures off.': 'Teksturat fotografike u fikën.',
  'Menu': 'Menyja', 'Scene & room settings': 'Skena & cilësimet e dhomës', 'Pin / hide the inspector': 'Fikso / fshih inspektorin', 'Drawings: plan and elevations with dimensions': 'Vizatimet: plani dhe pamjet ballore me përmasa',
  'Reports: cut list, hardware, nesting, quote': 'Raportet: lista e prerjes, aksesorët, shtrirja, oferta', 'Views': 'Pamjet',
});

const RULES = [
  [/^Base (\d+) · (\d+) doors?$/, (m, w, n) => `Element poshtë ${w} · ${n} ${n === '1' ? 'derë' : 'dyer'}`],
  [/^Pull-out (\d+) \(bottles\/oil\)$/, 'Raft i tërheqshëm $1 (shishe/vaj)'],
  [/^Drawers (\d+) · (\d+) drawers$/, 'Sirtarë $1 · $2 sirtarë'],
  [/^Sink unit (\d+)$/, 'Element lavapjate $1'],
  [/^Hob unit (\d+) · 3 drawers$/, 'Element gatimi $1 · 3 sirtarë'],
  [/^Blind corner (\d+) · blind (right|left)$/, (m, w, s) => `Kënd i verbër ${w} · ${s === 'right' ? 'djathtas' : 'majtas'}`],
  [/^L-corner (\d+)×(\d+) · folding doors · (right|left)$/, (m, a, b, s) => `Kënd L ${a}×${b} · dyer të palosshme · ${s === 'right' ? 'djathtas' : 'majtas'}`],
  [/^Island unit (\d+)$/, 'Element ishulli $1'], [/^Island drawers (\d+)$/, 'Ishull me sirtarë $1'],
  [/^Wall (\d+)×(\d+) · (\d+) doors?$/, (m, w, h, n) => `Element muri ${w}×${h} · ${n} ${n === '1' ? 'derë' : 'dyer'}`],
  [/^Lift-up (\d+)×(\d+)$/, 'Me ngritje $1×$2'], [/^Glass display (\d+)×(\d+)$/, 'Vitrinë xhami $1×$2'], [/^Open wall shelf (\d+)×(\d+)$/, 'Raft i hapur muri $1×$2'],
  [/^Tall larder (\d+)×(\d+)$/, 'Element i lartë $1×$2'],
  [/^Wardrobe (\d+)×(\d+) with drawers$/, 'Gardërobë $1×$2 me sirtarë'], [/^Wardrobe (\d+)×(\d+)$/, 'Gardërobë $1×$2'],
  [/^Bookcase (\d+)×(\d+)$/, 'Bibliotekë $1×$2'], [/^TV unit (\d+)$/, 'Komodinë TV $1'], [/^Chest of drawers (\d+)$/, 'Komo me sirtarë $1'],
  [/^Nightstand (\d+)$/, 'Komodinë nate $1'], [/^Sideboard (\d+)$/, 'Bufe $1'], [/^Shoe cabinet (\d+) · tip-out$/, 'Këpucore $1 · me rrotullim'],
  [/^Office cabinet (\d+)$/, 'Dollap zyre $1'], [/^Wall-hung vanity (\d+)$/, 'Element banjoje i varur $1'], [/^Bathroom tall unit (\d+)$/, 'Kolonë banjoje $1'],
  [/^(\d+) variants · Quick swap$/, '$1 variante · Ndërrim i shpejtë'], [/^(\d+)×(\d+) · click on a wall$/, '$1×$2 · kliko mbi një mur'],
  [/^(\d+) cop(?:y|ies — edits change all)$/, (m, n) => (n === '1' ? '1 kopje' : `${n} kopje — ndryshimet prekin të gjitha`)],
  [/^(\d+) items selected$/, '$1 elemente të zgjedhura'], [/^(\d+) units$/, '$1 elemente'],
  [/^(.+) ((Carcass|Fronts|Backs|Worktops|Glass))$/, (m, n, g) => `${SQ[n] || n} (${SQ[g] || g})`],
  [/^(S+) · (.+?) (d+×d+×d+)$/, (m, c, t, d) => `${c} · ${SQ[t] || t} ${d}`],
  [/^(.+) — M move · Q rotate · O open · type a size in Measurements$/, '$1 — M lëviz · Q rrotullo · O hap · shkruaj përmasat te Matjet'],
  [/^Kitchen created: (d+) items. Click anything to change it — or press Render.$/, 'Kuzhina u krijua: $1 elemente. Kliko çdo gjë për ta ndryshuar — ose shtyp Render.'],
  [/^Style applied: (.+)$/, (m, n) => `Stili u zbatua: ${SQ[n] || n}`],
  [/^Render all scenes \((\d+)\)$/, 'Rendero të gjitha skenat ($1)'],
  [/^(\d+) render elements saved\.$/, '$1 elemente të renderit u ruajtën.'],
  [/^Scene (\d+)\/(\d+) · (.+)$/, 'Skena $1/$2 · $3'],
  [/^Welcome to (.+)$/, 'Mirë se vini në $1'], [/^Elevation · wall ([A-Z])$/, 'Pamja ballore · muri $1'], [/^Elevation ([A-Z])$/, 'Pamja ballore $1'],
  [/^Scale 1:(\d+)$/, 'Shkalla 1:$1'], [/^Sheet (\d+) \/ (\d+)$/, 'Fleta $1 / $2'], [/^Scene (\d+)$/, 'Skena $1'],
  [/^(\d+) \/ (\d+) samples · (\d+) s$/, '$1 / $2 kampione · $3 s'], [/^(\d+) \/ (\d+) samples · (\d+) s · (\d+) % still sampling$/, '$1 / $2 kampione · $3 s · $4 % ende në kampionim'],[/^Done · (\d+) samples in (\d+) s$/, 'Gati · $1 kampione në $2 s'],
  [/^Editing (.+)$/, 'Duke ndryshuar $1'],
  [/^Wall moved ([+-]?\d+) mm$/, 'Muri u lëviz $1 mm'], [/^Elevation of wall ([A-Z])$/, 'Pamja ballore e murit $1'],
  [/^Wall units ([+-]?\d+) mm$/, 'Elementet e murit $1 mm'], [/^Splashback (\d+) mm$/, 'Mbrojtësja e murit $1 mm'], [/^Width (\d+) mm \(([+-]?\d+)\)$/, 'Gjerësia $1 mm ($2)'],
  [/^(\d+) wall units? (raised|lowered) (\d+) mm$/, (m, n, d, v) => `${n} elemente muri u ${d === 'raised' ? 'ngritën' : 'ulën'} ${v} mm`],
  [/^Width (\d+) mm( · (\d+) neighbours? moved along)?$/, (m, w, x, n) => `Gjerësia ${w} mm${x ? ` · ${n} fqinjë u lëvizën bashkë` : ''}`], [/^Wall (\d+) mm$/, 'Muri $1 mm'], [/^(\d+) units? moved with the wall$/, '$1 elemente u lëvizën me murin'],
  [/^Move (-?\d+), (-?\d+) mm$/, 'Lëviz $1, $2 mm'],
  [/^excl\. VAT · (.+) incl\.$/, 'pa TVSH · $1 me TVSH'], [/^Same rates as the Quote report(.*)\.$/, (m, x) => `Të njëjtat çmime si te Oferta${x ? ' (të bllokuara nga oferta e dërguar)' : ''}.`],
  [/^Wall unit kept in the band: (bottom|top) at (\d+) mm \(Scene ▸ Rules\)$/, (m, e, v) => `Elementi i murit u mbajt në brez: ${e === 'bottom' ? 'fundi' : 'maja'} në ${v} mm (Skena ▸ Rregullat)`],
  [/^Free of the wall-unit band(.*)$/, 'I lirë nga brezi i elementeve të murit$1'],
  // appliance checks (js/modules/appliance-rules.js)
  [/^Hob (\d+) mm from a (wall|tall unit): keep at least 300 mm for pans and heat\.$/, (m, d, w) => `Pllaka e gatimit ${d} mm nga ${w === 'wall' ? 'muri' : 'elementi i lartë'}: mbaj të paktën 300 mm për enët dhe nxehtësinë.`],
  [/^Move the hob (\d+) mm away$/, 'Largoje pllakën e gatimit $1 mm'], [/^Extractor (\d+) mm off the hob's centre\.$/, 'Aspiratori $1 mm jashtë qendrës së pllakës së gatimit.'],
  [/^Extractor (\d+) mm above the hob: fit it 650–750 mm above \((too low: fire risk|too high: it draws poorly)\)\.$/, (m, d, why) => `Aspiratori ${d} mm mbi pllakën e gatimit: vendose 650–750 mm mbi të (${why.startsWith('too low') ? 'shumë ulët: rrezik zjarri' : 'shumë lart: thith dobët'}).`],
  [/^Dishwasher (\d+) mm from the sink: put it next to the sink for the water and drain\.$/, 'Pjatalarësja $1 mm nga lavapjata: vendose pranë lavapjatës për ujin dhe shkarkimin.'],
  [/^The fridge door needs (\d+) mm free in front: (\d+) items? in the way\.$/, 'Dera e frigoriferit ka nevojë për $1 mm të lira përpara: $2 sende pengojnë.'],
  [/^Oven at (\d+) mm: an oven at eye level must sit in a tall unit \(oven tower\)\.$/, 'Furra në $1 mm: një furrë në lartësinë e syve duhet të jetë në një element të lartë (kolonë furre).'],
  [/^⚠ (\d+) checks?$/, '⚠ $1 kontrolle'], [/^(.+) — done\.$/, '$1 — u krye.'],
  // inference cues
  [/^(Endpoint|Midpoint|On face|On red axis|On green axis|On blue axis|On edge extension)( \(in line\))?( · locked)?$/, (m, k, l, b) => `${{ Endpoint: 'Pikë fundore', Midpoint: 'Mesore', 'On face': 'Mbi faqe', 'On red axis': 'Në boshtin e kuq', 'On green axis': 'Në boshtin e gjelbër', 'On blue axis': 'Në boshtin blu', 'On edge extension': 'Në vazhdim të skajit' }[k]}${l ? ' (në vijë)' : ''}${b ? ' · e bllokuar' : ''}`],
  // precision input (move / rotate / push-pull, then type a value)
  [/^Move ([XYZ]+)( \(locked\))?: (-?\d+) mm — type a distance, Enter$/, (m, a, l, n) => `Lëviz ${a}${l ? ' (i bllokuar)' : ''}: ${n} mm — shkruaj distancën, Enter`],
  [/^Rotate: (-?[\d.]+)° — type an angle, Enter$/, 'Rrotullo: $1° — shkruaj këndin, Enter'],
  [/^Push\/Pull: (\w+) = (\d+) mm \(([+-]?\d+)\) — type the size, Enter$/, 'Shty/Tërhiq: $1 = $2 mm ($3) — shkruaj përmasën, Enter'],
  [/^Moved (-?\d+) mm along (X|Y|Z)$/, 'U lëviz $1 mm përgjatë $2'], [/^Moved (-?\d+) mm along the drag$/, 'U lëviz $1 mm në drejtim të tërheqjes'],
  [/^Moved (-?\d+), (-?\d+), (-?\d+) mm$/, 'U lëviz $1, $2, $3 mm'], [/^Rotated (-?[\d.]+)°$/, 'U rrotullua $1°'],
];

import { REGISTRY } from '../core/registry.js';
import DE from './locales/de.js';
import IT from './locales/it.js';
import TR from './locales/tr.js';
import ES from './locales/es.js';

export const LANGS = { en: 'English', sq: 'Shqip', de: 'Deutsch', it: 'Italiano', tr: 'Türkçe', es: 'Español' };
const DICTS = { de: DE, it: IT, tr: TR, es: ES };
/** The dictionary of a language (English → it), for coverage counts and the translators' export. */
export const dictOf = (lang) => (lang === 'sq' ? { ...SQ, ...REGISTRY.sq } : DICTS[lang] || {});
/** Locale for numbers and money per interface language. */
export const LOCALES = { en: 'en-GB', sq: 'sq-AL', de: 'de-DE', it: 'it-IT', tr: 'tr-TR', es: 'es-ES' };
const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur']);
export const locale = () => LOCALES[getLang()] || 'en-GB';
/** A number in the interface language's format (1 234,5 · 1.234,5 · 1,234.5). */
export const fmtNum = (v, d = 0) => (Number.isFinite(+v) ? new Intl.NumberFormat(locale(), { minimumFractionDigits: d, maximumFractionDigits: d }).format(+v) : String(v ?? ''));
/** A length in mm, formatted for the locale. */
export const fmtMm = (v) => `${fmtNum(Math.round(+v))} mm`;
/** Money: the currency symbol where the locale puts it (e.g. "1.234,50 €" in German, "€1,234.50" in English). */
export function fmtMoney(v, cur = '€', d = 2) {
  if (getLang() === 'en') return `${cur} ${fmtNum(v, d)}`; // the studio's own style in English
  const code = { '€': 'EUR', $: 'USD', '£': 'GBP', CHF: 'CHF', ALL: 'ALL', Lek: 'ALL', '₺': 'TRY', TL: 'TRY' }[cur];
  if (!code) return `${cur} ${fmtNum(v, d)}`;
  try { return new Intl.NumberFormat(locale(), { style: 'currency', currency: code, minimumFractionDigits: d, maximumFractionDigits: d }).format(+v || 0); } catch { return `${cur} ${fmtNum(v, d)}`; }
}
/** Right-to-left layout: 'auto' follows the language (none of the current ones is RTL), or forced 'rtl' / 'ltr'. */
export function getDir() { let d = 'auto'; try { d = localStorage.getItem('profin-dir') || 'auto'; } catch { /* storage off */ } return d === 'auto' ? (RTL_LANGS.has(getLang()) ? 'rtl' : 'ltr') : d; }
export function setDir(d) { try { localStorage.setItem('profin-dir', d); } catch { /* storage off */ } applyDir(); }
export function applyDir() {
  const dir = getDir();
  document.documentElement.dir = dir;
  let link = document.getElementById('rtl-css');
  if (dir === 'rtl' && !link) { link = Object.assign(document.createElement('link'), { id: 'rtl-css', rel: 'stylesheet', href: 'css/rtl.css' }); document.head.appendChild(link); }
  if (dir !== 'rtl') link?.remove();
}
/** Every English source string of the core dictionary (the translators' list, js/modules/a11y.js). */
export const SOURCE_STRINGS = () => Object.keys(SQ);
export function getLang() { try { return localStorage.getItem('profin-lang') || 'en'; } catch { return 'en'; } }
export function setLang(l) { try { localStorage.setItem('profin-lang', l); } catch { /* storage unavailable */ } location.reload(); }

let LANG = 'en', DICT = null;
function tr(text) {
  const s = text.trim();
  if (!s || s.length > 200) return null;
  let out = LANG === 'sq' ? SQ[s] ?? REGISTRY.sq[s] : DICT[s];
  if (out === undefined && s.endsWith(':')) { const k = s.slice(0, -1).trim(), b = LANG === 'sq' ? SQ[k] : DICT[k]; if (b) out = b + ':'; }
  if (out === undefined && LANG === 'sq') {
    for (const [re, rep] of RULES) if (re.test(s)) { out = s.replace(re, rep); break; }
  }
  if (out === undefined || out === s) return null;
  return text.replace(s, out);
}

function translateNode(root) {
  if (root.nodeType === 3) { const t = tr(root.nodeValue); if (t !== null) root.nodeValue = t; return; }
  if (root.nodeType !== 1 || root.tagName === 'SCRIPT' || root.tagName === 'STYLE') return;
  for (const attr of ['title', 'placeholder', 'aria-label']) if (root.hasAttribute?.(attr)) { const t = tr(root.getAttribute(attr)); if (t !== null) root.setAttribute(attr, t); }
  if (root.tagName === 'OPTION') { const t = tr(root.textContent); if (t !== null) root.textContent = t; return; }
  for (const c of root.childNodes) translateNode(c);
}

/** Start translating the page into the chosen language (no-op for English). */
export function startI18n() {
  const lang = getLang();
  document.documentElement.lang = lang;
  applyDir();
  if (lang === 'en') return;
  LANG = lang; DICT = DICTS[lang] || {};
  translateNode(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
      if (m.type === 'attributes') translateNode(m.target);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder', 'aria-label'] });
}
