ARMENDI CABINET STUDIO PRO v5.6.41
GOLA SMART COMPONENT EDITOR — NATIVE PARAMETRIC RESIZE FIX
Build: 2026-08-30

RREGULLIM KRITIK
- "Edito Komponentat / Smart Component Editor" nuk përdor më proportional generic resize për korpuset AJ Cabinet me source=GOLA.
- W/H/D për GOLA delegohen te motori parametrik AJCabinetProductionSystem.update_cabinet.
- Kolonat GOLA me furrë/mikrovalë ruajnë stack-un teknik, frontet e kyçura dhe ApplianceVolume.
- Ndryshimi i lartësisë absorbohet vetëm nga pjesët e lejuara / fronti i sipërm AUTO sipas SOURCE_DVH + ABSOLUTE TOP FRONT.
- Korpuset standarde dhe komponentat e tjera vazhdojnë motorin ekzistues Smart Resize pa ndryshim.
- Editor Smart lexon trashësinë e panelit, sokllën dhe këmbët nga AJ_CABINET_SYSTEM për të shmangur rikthimin në default gjatë një resize të thjeshtë.

SIGURI
Nëse motori native AJ Cabinet nuk është i disponueshëm ose rindërtimi dështon, GOLA nuk kalon në generic scale. Sistemi kthen gabim dhe lë modelin pa deformim proporcional të qëllimshëm.
