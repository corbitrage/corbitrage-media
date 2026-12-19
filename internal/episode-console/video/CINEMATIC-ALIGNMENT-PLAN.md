# Episode 1 — cinematic Sippu alignment (draft)

Status: production-design draft only. This document does not approve a final character design, Telugu script, voice track, or release.

## Source audit

The current renderer is `scene.html` plus `render.js`. It builds flat SVG characters and scenes at 540×960, then Playwright captures frames at deviceScaleFactor 2 (1080×1920) at 24 fps. The current Sippu is a flat amber rectangular tea cup with a moustache; it does not match the supplied reference's transparent tapered glass, frothy chai, curled moustache, checked scarf, thin dark limbs, and warm tea-stall setting.

The current Episode 1 scene 1 is a home desk/calendar scene. The supplied reference is an Indian neighbourhood tea stall. Merely changing colours or adding a background gradient will not create visual continuity. A separate cinematic scene implementation is required.

## Character lock — Sippu

Treat the 19 December 2026 user-supplied tea-stall still as the primary visual reference.

Keep these identity anchors unchanged across every shot:
- Transparent, slightly tapered glass tumbler, wider at the rim.
- Amber-brown chai with a creamy/frothy top visible through the glass.
- Large expressive brown eyes with catchlights; small nose; expressive brows.
- Prominent curled black moustache and friendly smile.
- Thin dark arms and legs; simple brown footwear.
- Red, cream and muted-green checked scarf around the lower glass, with one end hanging down.
- Fine steam above the tea, never crossing the face.

Do not reuse the current flat cup geometry as the final design. It may remain as a legacy fallback only.

## Character continuity — Chinnu

Retain the existing Episode 1 Chinnu design as a provisional reference until the owner confirms it against the original Episode 1 video. Keep her pink saree, teal blouse, hair bun, flowers and bindi consistent. Do not redesign her face or clothing based only on the Sippu still.

## Visual treatment

Target a polished, warm, cinematic 3D animated-film look:
- Indian neighbourhood tea stall, worn wooden counter, kettle, glass jars and hanging snack packets.
- Golden-hour side/back light, warm amber highlights and natural deep shadows.
- Shallow depth of field; Sippu and Chinnu sharp, background softly blurred.
- Natural glass reflections and refraction, readable tea level and scarf fabric texture.
- Vertical 9:16 framing; faces and gestures inside the central safe area.
- Avoid generic coffee-shop styling, over-saturated colours, floating money, performance charts, AMC/fund logos, and text generated inside the image.

## Revised four-scene visual plan

1. **Tea-stall introduction (0–8s):** Establish the neighbourhood tea stall. Sippu stands on the counter beside a small paper calendar/notebook. He gestures gently while steam rises. Camera makes a slow push-in. Keep the counter props secondary; Sippu is the focal point.
2. **Chinnu's question (8–17s):** Chinnu, in her confirmed pink-saree design, asks Sippu a question. Use a two-shot at the counter, then a gentle over-the-shoulder close-up. Sippu listens, nods and replies. Preserve eye-lines and character scale.
3. **Family goal (17–28s):** Cut to a warm home interior with a family discussing a long-term household goal. Use a simple school bag or house model as a symbol; no money piles, return charts or outcome imagery. This scene may be a separate cinematic environment, but must share the same lighting and material quality.
4. **Closing two-shot (28–36s):** Return to the tea stall. Sippu and Chinnu stand together. Leave clean lower-third space for editor-added Telugu/English captions and the approved disclosure. No generated lettering or logo inside the image.

## Draft narration retained for review

The existing Telugu lines in `scene.html` are drafts, not approved narration. Keep the timing as a rough animatic guide only. A native Telugu speaker must review grammar, naturalness, pronunciation and meaning before any voice generation or final edit.

## Renderer changes required before a visual preview

The current `scene.html` needs a separate cinematic implementation rather than cosmetic edits:
1. Replace the flat Sippu vector with a consistent 3D-style character asset or a carefully layered high-resolution illustration based on the approved still.
2. Add a reusable tea-stall environment and consistent warm lighting; retain the existing 9:16 stage and caption-safe regions.
3. Rebuild scene 1 around the tea stall and add camera movement through layered parallax rather than moving the character alone.
4. Rebuild the two-shot and Chinnu close-up with locked character references and matching scale/eye-lines.
5. Use consistent still/character references for scene 3 and the closing shot.
6. Keep text, subtitles, disclosure and logo as editor/render overlays, not generated image text.
7. Render five low-resolution stills first; inspect face, moustache, scarf, tea level, hands, saree and background continuity. Only then render a low-resolution motion preview.
8. Keep the existing flat-vector `scene.html` untouched until the cinematic replacement passes review. Preserve it as a rollback source.

## Review gates

- Owner confirms Sippu's visual reference and approves the character lock.
- Owner confirms Chinnu's look against the original video.
- Native Telugu reviewer approves the final script and pronunciation.
- Adviser/compliance reviewer checks the final disclosure and financial wording.
- Owner approves the final rendered video.

No production schedule, Metricool record, public website, main branch, or publishing setting may be changed by this draft. Do not generate paid voice or video assets, schedule, or publish without separate approval.
