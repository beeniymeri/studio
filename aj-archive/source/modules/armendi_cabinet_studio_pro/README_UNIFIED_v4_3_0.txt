ARMENDI CABINET STUDIO PRO v4.3.0 — REAL COMPONENT PREVIEW

RREGULLIMI KRYESOR
- Component Finder nuk shfaq më ikonën AJ për korpuset virtuale.
- Preview gjenerohet nga gjeometria parametrike e çdo modeli AJ Cabinet.
- Standard catalog JSON (boxes) dhe GOLA compact CAD schema (p/s/t/m) mbështeten.
- 7 modelet wardrobe me master .SKP përdorin thumbnail-in real të SketchUp-it, jo ikonën AJ.
- Preview shfaqet si thumbnail në kartelë dhe si STUDIO PREVIEW i madh djathtas.
- Ngarkimi është lazy me IntersectionObserver: gjenerohen vetëm preview-t që hyjnë në ekran.
- 7,986 komponentat nuk gjenerohen të gjithë në startup.
- Cache në memorie kufizohet në 600 preview të fundit.
- Nëse një model i veçantë nuk mund të lexohet, përdoret ikona AJ vetëm si fallback.

INTEGRIMI QË MBETET AKTIV
- Component Finder është burimi i databazës së dukshme.
- AJ Cabinet Editor dhe Smart Editor 3D punojnë mbi të njëjtat komponenta.
- Komponentat e Finder-it adoptohen nga AJ Cabinet metadata.
- Korpuset parametrike AJ vazhdojnë të përdorin motorin origjinal të prodhimit.
