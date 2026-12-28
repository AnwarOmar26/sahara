# سهرة

Gaming application in Lebanese Arabic, RTL. The user's navy, gold and game-specific colors are the visual system. This is an interactive phone game lobby, with no marketing sections or decorative remote assets.

Base #0d1426; panels #141e33; borders #2a354c; text #f7f1e8; muted #9ca8bf; gold #f4bc6a. Local Noto Sans Arabic at 400, 600 and 700. A quiet sidebar holds the persistent room; game cards use recognizable local SVG icons and their own accent. Large buzzer targets, high contrast paper canvases, foldable private role panels, explicit server feedback and readable turn timers carry the gameplay.

Lobby tiles are two columns on phones and three on larger screens. Phone controls precede secondary host tools. Only the winner reveal uses native Web Animations, cleaned up on unmount. All interactive buttons have press feedback, focus rings and reduced motion support. Sound is synthesized locally through Web Audio after a gesture and starts muted.

Guidance reviewed: installed frontend-design, design-taste-frontend, vercel-react-best-practices, gsap-core and gsap-react; project-local official OpenAI security-best-practices and playwright. The requested application scope and explicit color palette take priority over marketing-site recipes. GSAP's non-open-source standard license conflicted with the requested dependency constraint; native animation replaces it. The Playwright test runner is used for the user's requested repeatable automated testing.

