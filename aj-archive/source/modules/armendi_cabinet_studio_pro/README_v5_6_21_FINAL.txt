ARMENDI CABINET STUDIO PRO v5.6.21
CNC FRONT — SMART UV IMPRINT / COPLANAR PATCH ENGINE

- Fix për rastin kur SMART UV e gjente ballinën por nuk krijonte asnjë groove.
- UV basis përdor vetëm outer_loop, jo vijat e brendshme të një fronti të ndarë.
- Envelope i ballinës mblidhet nga të gjitha faqet coplanare të së njëjtës ballinë.
- Groove imprint përdor add_line + Edge#find_faces + adjacency të edge-ve.
- Fallback add_face + scan i plane faces.
- Nëse një groove ndahet nga një vijë ekzistuese, të gjitha pjesët e groove-it shtyhen në të njëjtën thellësi.
- Asnjë pushpull i verbër mbi faqen e madhe të derës.
