# Design audit: 015 US2 (#196)

These are the findings for spec 015 (FR-009), recorded before any fixes. `pnpm design:audit` rewrites the table between the markers.

- **What it scans:** every hardcoded colour, radius and transition duration in `app/globals.css` and `components/**/*.tsx`.
- **How it matches:** each value is matched to the nearest `DESIGN.md` token **of the same role** (text, background, border, shadow, radius or motion), by OKLab distance for colours.
- **Classes:**
  - **equal** (ΔE < 0.005): replace with the token;
  - **close** (< 0.03): merge into the token;
  - **far:** add a token with a role, or document an exception.

The "Review items" section below the table is kept by hand: the #192–#194 findings, hand-made plurals and raw timestamps, each with its file and fix.

## Findings

<!-- design:audit start -->

| id   | file:line            | value       | role     | selector                                   | nearest token                | distance | class     | fix       | status                  |
| ---- | -------------------- | ----------- | -------- | ------------------------------------------ | ---------------------------- | -------- | --------- | --------- | ----------------------- |
| A229 | app/globals.css:243  | `#b0c891`   | bg       | `.status-dot`                              | —                            | —        | exception | exception | documented in DESIGN.md |
| A230 | app/globals.css:302  | `#b9cba2`   | text     | `.studio-note button`                      | —                            | —        | exception | exception | documented in DESIGN.md |
| A231 | app/globals.css:357  | `#51584c`   | text     | `.breadcrumb-slash`                        | —                            | —        | exception | exception | documented in DESIGN.md |
| A232 | app/globals.css:455  | `#dae3cd`   | text     | `.library-tabs > button.selected`          | —                            | —        | exception | exception | documented in DESIGN.md |
| A233 | app/globals.css:573  | `#34412b55` | bg       | `.evolution-badge`                         | —                            | —        | exception | exception | documented in DESIGN.md |
| A234 | app/globals.css:578  | `#c7acbc`   | text     | `.rose .evolution-badge`                   | —                            | —        | exception | exception | documented in DESIGN.md |
| A235 | app/globals.css:579  | `#55434e`   | border   | `.rose .evolution-badge`                   | —                            | —        | exception | exception | documented in DESIGN.md |
| A236 | app/globals.css:580  | `#48303f44` | bg       | `.rose .evolution-badge`                   | —                            | —        | exception | exception | documented in DESIGN.md |
| A237 | app/globals.css:658  | `#989f90`   | border   | `.notion-icon`                             | —                            | —        | exception | exception | documented in DESIGN.md |
| A238 | app/globals.css:679  | `#10130e1c` | bg       | `.card-footer`                             | —                            | —        | exception | exception | documented in DESIGN.md |
| A239 | app/globals.css:710  | `#191d1655` | bg       | `.create-persona-row`                      | —                            | —        | exception | exception | documented in DESIGN.md |
| A240 | app/globals.css:733  | `#c6d5b1`   | text     | `.create-persona-row b`                    | —                            | —        | exception | exception | documented in DESIGN.md |
| A241 | app/globals.css:789  | `#1a1e17`   | bg       | `.room-card`                               | —                            | —        | exception | exception | documented in DESIGN.md |
| A242 | app/globals.css:812  | `#a6b68f`   | text     | `.room-symbol`                             | —                            | —        | exception | exception | documented in DESIGN.md |
| A243 | app/globals.css:847  | `#1a1e17`   | border   | `.avatar-stack .portrait + .portrait`      | —                            | —        | exception | exception | documented in DESIGN.md |
| A244 | app/globals.css:868  | `#a4b590`   | bg       | `.room-mode > span`                        | —                            | —        | exception | exception | documented in DESIGN.md |
| A245 | app/globals.css:1487 | `#7b8e67`   | bg       | `.timeline-dot`                            | —                            | —        | exception | exception | documented in DESIGN.md |
| A001 | app/globals.css:61   | `#c6db9d44` | bg       | `::selection`                              | colors.overlay.selection     | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A002 | app/globals.css:65   | `180ms`     | duration | `button`                                   | motion.fast                  | 0ms      | equal     | tokenise  | fixed (015 PR2)         |
| A003 | app/globals.css:66   | `180ms`     | duration | `button`                                   | motion.fast                  | 0ms      | equal     | tokenise  | fixed (015 PR2)         |
| A004 | app/globals.css:79   | `6px`       | radius   | `select`                                   | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A005 | app/globals.css:95   | `#101211`   | bg       | `.sidebar`                                 | colors.surface.sidebar       | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A006 | app/globals.css:96   | `#272a26`   | border   | `.sidebar`                                 | colors.border.subtle         | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A007 | app/globals.css:114  | `#c6db9d`   | text     | `.brand > svg`                             | colors.primary               | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A008 | app/globals.css:118  | `#babfb5`   | text     | `.brand-light`                             | colors.text.soft             | 0.029    | close     | tokenise  | fixed (015 PR2)         |
| A009 | app/globals.css:125  | `#2d302b`   | border   | `.workspace`                               | colors.border.default        | 0.012    | close     | tokenise  | fixed (015 PR2)         |
| A010 | app/globals.css:126  | `7px`       | radius   | `.workspace`                               | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A011 | app/globals.css:133  | `#1a1c19`   | bg       | `.workspace`                               | colors.surface.card          | 0.006    | close     | tokenise  | fixed (015 PR2)         |
| A012 | app/globals.css:141  | `#7f857b`   | text     | `.workspace small, .profile small`         | colors.text.subtle           | 0.015    | close     | tokenise  | fixed (015 PR2)         |
| A013 | app/globals.css:150  | `#404737`   | border   | `.workspace-icon`                          | colors.border.olive          | 0.027    | close     | tokenise  | fixed (015 PR2)         |
| A014 | app/globals.css:151  | `#d0dfb6`   | text     | `.workspace-icon`                          | colors.text.accent           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A015 | app/globals.css:152  | `#303729`   | bg       | `.workspace-icon`                          | colors.fill.raised           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A016 | app/globals.css:153  | `6px`       | radius   | `.workspace-icon`                          | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A017 | app/globals.css:159  | `#969d93`   | text     | `.nav-section-label`                       | colors.text.quiet            | 0.021    | close     | tokenise  | fixed (015 PR2)         |
| A018 | app/globals.css:172  | `6px`       | radius   | `.nav-item`                                | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A019 | app/globals.css:173  | `#92978e`   | text     | `.nav-item`                                | colors.text.muted            | 0.006    | close     | tokenise  | fixed (015 PR2)         |
| A020 | app/globals.css:184  | `#20241e`   | bg       | `.nav-item:hover, .persona-nav:hover`      | colors.surface.popover       | 0.008    | close     | tokenise  | fixed (015 PR2)         |
| A021 | app/globals.css:185  | `#e7eadd`   | text     | `.nav-item:hover, .persona-nav:hover`      | colors.text.default          | 0.011    | close     | tokenise  | fixed (015 PR2)         |
| A022 | app/globals.css:188  | `#293024`   | bg       | `.nav-item.active`                         | colors.fill.olive-soft       | 0.003    | equal     | tokenise  | fixed (015 PR2)         |
| A023 | app/globals.css:189  | `#d0e2b0`   | text     | `.nav-item.active`                         | colors.text.accent           | 0.013    | close     | tokenise  | fixed (015 PR2)         |
| A024 | app/globals.css:194  | `#a2ab95`   | text     | `.nav-item small`                          | colors.text.sage             | 0.007    | close     | tokenise  | fixed (015 PR2)         |
| A025 | app/globals.css:198  | `#303526`   | bg       | `.nav-count`                               | colors.fill.raised           | 0.007    | close     | tokenise  | fixed (015 PR2)         |
| A026 | app/globals.css:199  | `#bfcda7`   | text     | `.nav-count`                               | colors.text.light            | 0.025    | close     | tokenise  | fixed (015 PR2)         |
| A027 | app/globals.css:200  | `4px`       | radius   | `.nav-count`                               | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A028 | app/globals.css:216  | `#acb0a6`   | text     | `.persona-nav`                             | colors.text.sage             | 0.023    | close     | tokenise  | fixed (015 PR2)         |
| A029 | app/globals.css:218  | `6px`       | radius   | `.persona-nav`                             | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A030 | app/globals.css:226  | `#303526`   | bg       | `.persona-nav .sample-tag`                 | colors.fill.raised           | 0.007    | close     | tokenise  | fixed (015 PR2)         |
| A031 | app/globals.css:227  | `#bfcda7`   | text     | `.persona-nav .sample-tag`                 | colors.text.light            | 0.025    | close     | tokenise  | fixed (015 PR2)         |
| A032 | app/globals.css:228  | `4px`       | radius   | `.persona-nav .sample-tag`                 | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A033 | app/globals.css:236  | `#242b20`   | bg       | `.persona-nav.active`                      | colors.fill.olive            | 0.007    | close     | tokenise  | fixed (015 PR2)         |
| A035 | app/globals.css:247  | `#454c40`   | bg       | `.muted-dot`                               | colors.fill.strong           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A036 | app/globals.css:256  | `#ffffff0d` | shadow   | `.portrait`                                | colors.overlay.highlight     | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A037 | app/globals.css:277  | `#2c3128`   | border   | `.studio-note`                             | colors.border.default        | 0.014    | close     | tokenise  | fixed (015 PR2)         |
| A038 | app/globals.css:278  | `#20261b`   | bg       | `.studio-note`                             | colors.fill.olive-dim        | 0.012    | close     | tokenise  | fixed (015 PR2)         |
| A039 | app/globals.css:278  | `#171b16`   | bg       | `.studio-note`                             | colors.fill.olive-deep       | 0.009    | close     | tokenise  | fixed (015 PR2)         |
| A040 | app/globals.css:279  | `7px`       | radius   | `.studio-note`                             | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A041 | app/globals.css:284  | `#aabd91`   | text     | `.note-icon`                               | colors.text.soft             | 0.029    | close     | tokenise  | fixed (015 PR2)         |
| A042 | app/globals.css:295  | `#909786`   | text     | `.studio-note p`                           | colors.text.muted            | 0.015    | close     | tokenise  | fixed (015 PR2)         |
| A044 | app/globals.css:307  | `#282c25`   | border   | `.profile`                                 | colors.border.subtle         | 0.008    | close     | tokenise  | fixed (015 PR2)         |
| A045 | app/globals.css:317  | `#9ba092`   | text     | `.profile button`                          | colors.text.quiet            | 0.023    | close     | tokenise  | fixed (015 PR2)         |
| A046 | app/globals.css:323  | `#665d47`   | border   | `.profile-avatar`                          | colors.border.warm           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A047 | app/globals.css:327  | `#454032`   | bg       | `.profile-avatar`                          | colors.fill.warm             | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A048 | app/globals.css:328  | `#d3cbb4`   | text     | `.profile-avatar`                          | colors.text.light            | 0.022    | close     | tokenise  | fixed (015 PR2)         |
| A049 | app/globals.css:345  | `#272a26`   | border   | `.topbar`                                  | colors.border.subtle         | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A050 | app/globals.css:351  | `#c9cdc2`   | text     | `.topbar`                                  | colors.text.light            | 0.018    | close     | tokenise  | fixed (015 PR2)         |
| A051 | app/globals.css:354  | `#7d8478`   | text     | `.breadcrumb-muted`                        | colors.text.subtle           | 0.014    | close     | tokenise  | fixed (015 PR2)         |
| A053 | app/globals.css:370  | `#9ca591`   | text     | `.local-status`                            | colors.text.sage             | 0.026    | close     | tokenise  | fixed (015 PR2)         |
| A054 | app/globals.css:375  | `#30362a`   | bg       | `.top-divider`                             | colors.fill.raised           | 0.004    | equal     | tokenise  | fixed (015 PR2)         |
| A055 | app/globals.css:378  | `#9da491`   | text     | `.topbar-right button`                     | colors.text.sage             | 0.027    | close     | tokenise  | fixed (015 PR2)         |
| A056 | app/globals.css:387  | `#a7b491`   | text     | `.eyebrow`                                 | colors.text.sage             | 0.025    | close     | tokenise  | fixed (015 PR2)         |
| A057 | app/globals.css:397  | `#bed596`   | bg       | `.eyebrow > span`                          | colors.primary               | 0.020    | close     | tokenise  | fixed (015 PR2)         |
| A058 | app/globals.css:412  | `#f1eee5`   | text     | `.heading-row h1`                          | colors.text.default          | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A059 | app/globals.css:418  | `#969b8e`   | text     | `.heading-row p`                           | colors.text.quiet            | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A060 | app/globals.css:436  | `#2c3028`   | border   | `.library-toolbar`                         | colors.border.default        | 0.015    | close     | tokenise  | fixed (015 PR2)         |
| A061 | app/globals.css:446  | `#89917f`   | text     | `.library-tabs > button`                   | colors.text.muted            | 0.027    | close     | tokenise  | fixed (015 PR2)         |
| A063 | app/globals.css:456  | `#c6db9d`   | border   | `.library-tabs > button.selected`          | colors.primary               | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A064 | app/globals.css:460  | `#2a3025`   | bg       | `.library-tabs span`                       | colors.fill.olive-soft       | 0.005    | equal     | tokenise  | fixed (015 PR2)         |
| A065 | app/globals.css:461  | `#343c2d`   | border   | `.library-tabs span`                       | colors.border.olive          | 0.016    | close     | tokenise  | fixed (015 PR2)         |
| A066 | app/globals.css:462  | `4px`       | radius   | `.library-tabs span`                       | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A067 | app/globals.css:466  | `#b0bba3`   | text     | `.library-tabs span`                       | colors.text.soft             | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A068 | app/globals.css:472  | `#30352c`   | border   | `.toolbar-search`                          | colors.border.default        | 0.009    | close     | tokenise  | fixed (015 PR2)         |
| A069 | app/globals.css:473  | `#191d17`   | bg       | `.toolbar-search`                          | colors.fill.olive-deep       | 0.004    | equal     | tokenise  | fixed (015 PR2)         |
| A070 | app/globals.css:474  | `6px`       | radius   | `.toolbar-search`                          | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A071 | app/globals.css:478  | `#798370`   | text     | `.toolbar-search`                          | colors.text.subtle           | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A072 | app/globals.css:490  | `#343b2f`   | border   | `.toolbar-search kbd`                      | colors.border.olive          | 0.019    | close     | tokenise  | fixed (015 PR2)         |
| A073 | app/globals.css:492  | `3px`       | radius   | `.toolbar-search kbd`                      | rounded.xs                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A074 | app/globals.css:493  | `#7e8875`   | text     | `.toolbar-search kbd`                      | colors.text.subtle           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A075 | app/globals.css:500  | `#a0aa93`   | text     | `.sort-button`                             | colors.text.sage             | 0.011    | close     | tokenise  | fixed (015 PR2)         |
| A076 | app/globals.css:503  | `#30352c`   | border   | `.sort-button`                             | colors.border.default        | 0.009    | close     | tokenise  | fixed (015 PR2)         |
| A077 | app/globals.css:504  | `6px`       | radius   | `.sort-button`                             | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A078 | app/globals.css:515  | `#34382f`   | border   | `.persona-card`                            | colors.border.default        | 0.019    | close     | tokenise  | fixed (015 PR2)         |
| A079 | app/globals.css:517  | `#26302266` | bg       | `.persona-card`                            | colors.identity-tint.default | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A080 | app/globals.css:517  | `#1a1e18`   | bg       | `.persona-card`                            | colors.fill.olive-deep       | 0.007    | close     | tokenise  | fixed (015 PR2)         |
| A081 | app/globals.css:518  | `9px`       | radius   | `.persona-card`                            | rounded.lg                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A082 | app/globals.css:521  | `200ms`     | duration | `.persona-card`                            | motion.base                  | 0ms      | equal     | tokenise  | fixed (015 PR2)         |
| A083 | app/globals.css:522  | `200ms`     | duration | `.persona-card`                            | motion.base                  | 0ms      | equal     | tokenise  | fixed (015 PR2)         |
| A084 | app/globals.css:527  | `#626c51`   | border   | `.persona-card:hover`                      | colors.border.accent-muted   | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A085 | app/globals.css:532  | `#27303966` | bg       | `.persona-card.blue`                       | colors.identity-tint.blue    | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A086 | app/globals.css:532  | `#1b1e1e`   | bg       | `.persona-card.blue`                       | colors.surface.card          | 0.004    | equal     | tokenise  | fixed (015 PR2)         |
| A087 | app/globals.css:533  | `#303638`   | border   | `.persona-card.blue`                       | colors.border.default        | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A088 | app/globals.css:537  | `#372b3366` | bg       | `.persona-card.rose`                       | colors.identity-tint.rose    | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A089 | app/globals.css:537  | `#201d1e`   | bg       | `.persona-card.rose`                       | colors.surface.card          | 0.011    | close     | tokenise  | fixed (015 PR2)         |
| A090 | app/globals.css:538  | `#3c3238`   | border   | `.persona-card.rose`                       | colors.border.default        | 0.030    | close     | tokenise  | fixed (015 PR2)         |
| A091 | app/globals.css:542  | `#38302466` | bg       | `.persona-card.amber`                      | colors.identity-tint.amber   | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A092 | app/globals.css:542  | `#211f1a`   | bg       | `.persona-card.amber`                      | colors.surface.popover       | 0.022    | close     | tokenise  | fixed (015 PR2)         |
| A093 | app/globals.css:543  | `#3d372b`   | border   | `.persona-card.amber`                      | colors.border.olive          | 0.028    | close     | tokenise  | fixed (015 PR2)         |
| A094 | app/globals.css:547  | `#32322b66` | bg       | `.persona-card.stone`                      | colors.identity-tint.stone   | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A095 | app/globals.css:547  | `#1f201c`   | bg       | `.persona-card.stone`                      | colors.surface.card          | 0.014    | close     | tokenise  | fixed (015 PR2)         |
| A096 | app/globals.css:548  | `#37392f`   | border   | `.persona-card.stone`                      | colors.border.olive          | 0.024    | close     | tokenise  | fixed (015 PR2)         |
| A097 | app/globals.css:561  | `#89917f`   | text     | `.card-more`                               | colors.text.muted            | 0.027    | close     | tokenise  | fixed (015 PR2)         |
| A098 | app/globals.css:569  | `#46543b`   | border   | `.evolution-badge`                         | colors.border.strong         | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A099 | app/globals.css:570  | `5px`       | radius   | `.evolution-badge`                         | rounded.sm                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A100 | app/globals.css:572  | `#c1d4a4`   | text     | `.evolution-badge`                         | colors.primary               | 0.025    | close     | tokenise  | fixed (015 PR2)         |
| A105 | app/globals.css:592  | `#e6e7dc`   | text     | `.card-identity h2`                        | colors.text.default          | 0.012    | close     | tokenise  | fixed (015 PR2)         |
| A106 | app/globals.css:598  | `#bbc9a7`   | text     | `.card-identity > span`                    | colors.text.light            | 0.025    | close     | tokenise  | fixed (015 PR2)         |
| A107 | app/globals.css:614  | `#a0a697`   | text     | `.persona-summary`                         | colors.text.sage             | 0.021    | close     | tokenise  | fixed (015 PR2)         |
| A108 | app/globals.css:631  | `#a4ad98`   | text     | `.card-knowledge`                          | colors.text.sage             | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A109 | app/globals.css:641  | `#3a4232`   | bg       | `.mini-divider`                            | colors.fill.warm             | 0.019    | close     | tokenise  | fixed (015 PR2)         |
| A110 | app/globals.css:647  | `#a7aea0`   | text     | `.tool-icons`                              | colors.text.sage             | 0.012    | close     | tokenise  | fixed (015 PR2)         |
| A112 | app/globals.css:659  | `2px`       | radius   | `.notion-icon`                             | rounded.xs                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A113 | app/globals.css:669  | `#343b2e`   | border   | `.card-footer`                             | colors.border.olive          | 0.019    | close     | tokenise  | fixed (015 PR2)         |
| A114 | app/globals.css:677  | `#87917a`   | text     | `.card-footer`                             | colors.text.subtle           | 0.029    | close     | tokenise  | fixed (015 PR2)         |
| A116 | app/globals.css:682  | `#303738`   | border   | `.blue .card-footer`                       | colors.border.default        | 0.018    | close     | tokenise  | fixed (015 PR2)         |
| A117 | app/globals.css:685  | `#3a3135`   | border   | `.rose .card-footer`                       | colors.border.default        | 0.024    | close     | tokenise  | fixed (015 PR2)         |
| A118 | app/globals.css:688  | `#3e382b`   | border   | `.amber .card-footer`                      | colors.border.olive          | 0.025    | close     | tokenise  | fixed (015 PR2)         |
| A119 | app/globals.css:702  | `#c3cbb7`   | text     | `.card-footer button`                      | colors.text.light            | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A120 | app/globals.css:709  | `#394030`   | border   | `.create-persona-row`                      | colors.border.olive          | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A122 | app/globals.css:711  | `7px`       | radius   | `.create-persona-row`                      | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A123 | app/globals.css:716  | `#939d85`   | text     | `.create-persona-row`                      | colors.text.quiet            | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A124 | app/globals.css:721  | `#465039`   | border   | `.add-circle`                              | colors.border.strong         | 0.012    | close     | tokenise  | fixed (015 PR2)         |
| A125 | app/globals.css:725  | `#aabe94`   | text     | `.add-circle`                              | colors.text.soft             | 0.026    | close     | tokenise  | fixed (015 PR2)         |
| A127 | app/globals.css:756  | `#8d9980`   | text     | `.section-heading h2 > span`               | colors.text.quiet            | 0.015    | close     | tokenise  | fixed (015 PR2)         |
| A128 | app/globals.css:757  | `#353f2c`   | border   | `.section-heading h2 > span`               | colors.border.olive          | 0.010    | close     | tokenise  | fixed (015 PR2)         |
| A129 | app/globals.css:758  | `4px`       | radius   | `.section-heading h2 > span`               | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A130 | app/globals.css:763  | `#8e9882`   | text     | `.section-heading p`                       | colors.text.quiet            | 0.016    | close     | tokenise  | fixed (015 PR2)         |
| A131 | app/globals.css:771  | `#adbba0`   | text     | `.section-heading > button`                | colors.text.soft             | 0.006    | close     | tokenise  | fixed (015 PR2)         |
| A132 | app/globals.css:788  | `#30372a`   | border   | `.room-card`                               | colors.border.default        | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A134 | app/globals.css:790  | `8px`       | radius   | `.room-card`                               | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A135 | app/globals.css:795  | `#526244`   | border   | `.room-card:hover`                         | colors.border.accent         | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A136 | app/globals.css:796  | `#20271c`   | bg       | `.room-card:hover`                         | colors.fill.olive            | 0.009    | close     | tokenise  | fixed (015 PR2)         |
| A137 | app/globals.css:807  | `#3c4532`   | border   | `.room-symbol`                             | colors.border.olive          | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A138 | app/globals.css:808  | `#292f23`   | bg       | `.room-symbol`                             | colors.fill.olive-soft       | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A139 | app/globals.css:809  | `8px`       | radius   | `.room-symbol`                             | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A141 | app/globals.css:824  | `#d6dfca`   | text     | `.room-card :is(h2, h3)`                   | colors.text.accent           | 0.029    | close     | tokenise  | fixed (015 PR2)         |
| A142 | app/globals.css:827  | `#7f8d72`   | text     | `.room-card :is(h2, h3) svg`               | colors.text.subtle           | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A143 | app/globals.css:832  | `#94a086`   | text     | `.room-card p`                             | colors.text.quiet            | 0.008    | close     | tokenise  | fixed (015 PR2)         |
| A145 | app/globals.css:852  | `#93a181`   | text     | `.avatar-stack > span:last-child`          | colors.text.quiet            | 0.014    | close     | tokenise  | fixed (015 PR2)         |
| A146 | app/globals.css:858  | `#39452f`   | border   | `.room-mode`                               | colors.border.olive          | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A147 | app/globals.css:859  | `4px`       | radius   | `.room-mode`                               | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A148 | app/globals.css:861  | `#a1b08f`   | text     | `.room-mode`                               | colors.text.sage             | 0.018    | close     | tokenise  | fixed (015 PR2)         |
| A150 | app/globals.css:873  | `#7e8c70`   | text     | `.room-footer > small`                     | colors.text.subtle           | 0.016    | close     | tokenise  | fixed (015 PR2)         |
| A151 | app/globals.css:881  | `#96a38a`   | text     | `.library-footer`                          | colors.text.quiet            | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A152 | app/globals.css:902  | `7px`       | radius   | `.member-option`                           | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A153 | app/globals.css:929  | `#2e3825`   | bg       | `.toast-message`                           | colors.fill.olive-raised     | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A154 | app/globals.css:930  | `#5e704a`   | border   | `.toast-message`                           | colors.border.accent-muted   | 0.019    | close     | tokenise  | fixed (015 PR2)         |
| A155 | app/globals.css:931  | `9px`       | radius   | `.toast-message`                           | rounded.lg                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A156 | app/globals.css:937  | `#0005`     | shadow   | `.toast-message`                           | colors.overlay.shadow-sm     | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A157 | app/globals.css:979  | `#8f9b86`   | text     | `.chat-date`                               | colors.text.quiet            | 0.009    | close     | tokenise  | fixed (015 PR2)         |
| A158 | app/globals.css:996  | `#79836f`   | text     | `.message-name > span`                     | colors.text.subtle           | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A159 | app/globals.css:1002 | `#c1c9b6`   | text     | `.transcript [data-slot="bubble-content"]` | colors.text.light            | 0.006    | close     | tokenise  | fixed (015 PR2)         |
| A160 | app/globals.css:1012 | `#36462a66` | bg       | `.citation > button`                       | colors.overlay.primary-tint  | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A161 | app/globals.css:1013 | `3px`       | radius   | `.citation > button`                       | rounded.xs                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A162 | app/globals.css:1025 | `#536442`   | border   | `.citation-preview`                        | colors.border.accent         | 0.008    | close     | tokenise  | fixed (015 PR2)         |
| A163 | app/globals.css:1026 | `8px`       | radius   | `.citation-preview`                        | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A164 | app/globals.css:1027 | `#0009`     | shadow   | `.citation-preview`                        | colors.overlay.shadow-lg     | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A165 | app/globals.css:1045 | `7px`       | radius   | `.tool-call`                               | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A166 | app/globals.css:1066 | `#23291e`   | bg       | `.approval-card`                           | colors.fill.olive            | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A167 | app/globals.css:1067 | `#455339`   | border   | `.approval-card`                           | colors.border.strong         | 0.004    | equal     | tokenise  | fixed (015 PR2)         |
| A168 | app/globals.css:1069 | `8px`       | radius   | `.approval-card`                           | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A169 | app/globals.css:1076 | `#c6d9b1`   | text     | `.approval-card > div:first-child`         | colors.text.accent           | 0.022    | close     | tokenise  | fixed (015 PR2)         |
| A170 | app/globals.css:1081 | `#a4b195`   | text     | `.approval-card p`                         | colors.text.sage             | 0.013    | close     | tokenise  | fixed (015 PR2)         |
| A171 | app/globals.css:1092 | `#48513e`   | border   | `.composer`                                | colors.border.strong         | 0.012    | close     | tokenise  | fixed (015 PR2)         |
| A172 | app/globals.css:1093 | `11px`      | radius   | `.composer`                                | rounded.xl                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A173 | app/globals.css:1094 | `#1d2319`   | bg       | `.composer`                                | colors.fill.olive-dim        | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A174 | app/globals.css:1115 | `#7f8d71`   | text     | `.composer-bottom > span`                  | colors.text.subtle           | 0.018    | close     | tokenise  | fixed (015 PR2)         |
| A175 | app/globals.css:1120 | `#8f9a85`   | text     | `.composer-footnote`                       | colors.text.quiet            | 0.011    | close     | tokenise  | fixed (015 PR2)         |
| A176 | app/globals.css:1128 | `#181d15`   | bg       | `.context-panel`                           | colors.fill.olive-deep       | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A177 | app/globals.css:1153 | `#b6c0aa`   | text     | `.context-body`                            | colors.text.soft             | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A178 | app/globals.css:1165 | `#8d9c7f`   | text     | `.context-body h4`                         | colors.text.quiet            | 0.013    | close     | tokenise  | fixed (015 PR2)         |
| A179 | app/globals.css:1185 | `#89967b`   | text     | `.source-row small`                        | colors.text.quiet            | 0.027    | close     | tokenise  | fixed (015 PR2)         |
| A180 | app/globals.css:1208 | `#242c1d`   | bg       | `.autonomous-bar`                          | colors.fill.olive-vivid      | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A181 | app/globals.css:1211 | `#3a472f`   | border   | `.autonomous-bar`                          | colors.border.olive          | 0.024    | close     | tokenise  | fixed (015 PR2)         |
| A182 | app/globals.css:1215 | `#a6b297`   | text     | `.autonomous-bar small`                    | colors.text.sage             | 0.015    | close     | tokenise  | fixed (015 PR2)         |
| A183 | app/globals.css:1220 | `#465139`   | bg       | `.budget-meter`                            | colors.fill.olive-strong     | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A184 | app/globals.css:1221 | `4px`       | radius   | `.budget-meter`                            | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A185 | app/globals.css:1231 | `#9daa8d`   | text     | `.pause-note`                              | colors.text.sage             | 0.019    | close     | tokenise  | fixed (015 PR2)         |
| A186 | app/globals.css:1237 | `8px`       | radius   | `.mention-options`                         | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A187 | app/globals.css:1300 | `9px`       | radius   | `.editor-surface`                          | rounded.lg                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A188 | app/globals.css:1358 | `#667456`   | border   | `.upload-area`                             | colors.border.accent-muted   | 0.025    | close     | tokenise  | fixed (015 PR2)         |
| A189 | app/globals.css:1359 | `#242c1d`   | bg       | `.upload-area`                             | colors.fill.olive-vivid      | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A190 | app/globals.css:1361 | `8px`       | radius   | `.upload-area`                             | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A191 | app/globals.css:1385 | `10px`      | radius   | `.evolution-proposal`                      | rounded.lg                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A192 | app/globals.css:1416 | `7px`       | radius   | `.soul-diff`                               | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A193 | app/globals.css:1421 | `#2c2421`   | bg       | `.soul-diff > div`                         | colors.surface.secondary     | 0.023    | close     | tokenise  | fixed (015 PR2)         |
| A194 | app/globals.css:1424 | `#26321e`   | bg       | `.soul-diff > div + div`                   | colors.fill.olive-raised     | 0.026    | close     | tokenise  | fixed (015 PR2)         |
| A195 | app/globals.css:1433 | `#c4c0b3`   | text     | `.soul-diff p`                             | colors.text.light            | 0.028    | close     | tokenise  | fixed (015 PR2)         |
| A196 | app/globals.css:1437 | `#c0d2ab`   | text     | `.soul-diff > div + div p`                 | colors.text.light            | 0.029    | close     | tokenise  | fixed (015 PR2)         |
| A198 | app/globals.css:1594 | `#0006`     | shadow   | `.context-panel`                           | colors.overlay.shadow        | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A199 | app/globals.css:1645 | `#0008`     | bg       | `.mobile-overlay`                          | colors.overlay.scrim         | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A200 | app/globals.css:1658 | `#a4b692`   | text     | `.mobile-menu`                             | colors.text.sage             | 0.029    | close     | tokenise  | fixed (015 PR2)         |
| A201 | app/globals.css:1805 | `8px`       | radius   | `.persona-message [data-slot="bubble"]`    | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A202 | app/globals.css:1805 | `8px`       | radius   | `.persona-message [data-slot="bubble"]`    | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A203 | app/globals.css:1848 | `4px`       | radius   | `.source-document mark`                    | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A204 | app/globals.css:2018 | `4px`       | radius   | `.citation-chip`                           | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A205 | app/globals.css:2034 | `#6b5a2f`   | border   | `.source-banner`                           | colors.border.warm           | 0.030    | close     | tokenise  | fixed (015 PR2)         |
| A206 | app/globals.css:2035 | `#2a2517`   | bg       | `.source-banner`                           | colors.fill.olive            | 0.017    | close     | tokenise  | fixed (015 PR2)         |
| A207 | app/globals.css:2036 | `#e6d3a3`   | text     | `.source-banner`                           | colors.text.warning          | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A208 | app/globals.css:2037 | `7px`       | radius   | `.source-banner`                           | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A209 | app/globals.css:2047 | `#0006`     | bg       | `.source-snapshot`                         | colors.overlay.shadow        | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A210 | app/globals.css:2048 | `7px`       | radius   | `.source-snapshot`                         | rounded.md                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A211 | app/globals.css:2076 | `14px`      | radius   | `.context-panel`                           | rounded.2xl                  | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A212 | app/globals.css:2076 | `14px`      | radius   | `.context-panel`                           | rounded.2xl                  | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A213 | app/globals.css:2077 | `#0008`     | shadow   | `.context-panel`                           | colors.overlay.scrim         | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A214 | app/globals.css:2119 | `12px`      | radius   | `.auth-card`                               | rounded.xl                   | 0px      | equal     | tokenise  | fixed (015 PR2)         |
| A215 | app/globals.css:2121 | `#181d15`   | bg       | `.auth-card`                               | colors.fill.olive-deep       | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A216 | app/globals.css:2135 | `#f0a8a0`   | text     | `.auth-card .auth-error`                   | colors.text.danger           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A217 | app/globals.css:2136 | `#6b3a36`   | border   | `.auth-card .auth-error`                   | colors.border.danger         | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A218 | app/globals.css:2137 | `8px`       | radius   | `.auth-card .auth-error`                   | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A219 | app/globals.css:2139 | `#2a1a18`   | bg       | `.auth-card .auth-error`                   | colors.fill.danger           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A220 | app/globals.css:2146 | `#f0a8a0`   | text     | `.auth-card .auth-field-error`             | colors.text.danger           | 0.000    | equal     | tokenise  | fixed (015 PR2)         |
| A221 | app/globals.css:2168 | `8px`       | radius   | `.memory-list li`                          | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A222 | app/globals.css:2222 | `4px`       | radius   | `.reply-markdown code`                     | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A223 | app/globals.css:2228 | `6px`       | radius   | `.reply-markdown pre`                      | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A224 | app/globals.css:2262 | `6px`       | radius   | `.reply-image`                             | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A225 | app/globals.css:2273 | `6px`       | radius   | `.reply-image-loaded`                      | rounded.sm                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A226 | app/globals.css:2283 | `#455339`   | border   | `.run-banner`                              | colors.border.strong         | 0.004    | equal     | tokenise  | fixed (015 PR2)         |
| A227 | app/globals.css:2284 | `8px`       | radius   | `.run-banner`                              | rounded.md                   | 1px      | close     | tokenise  | fixed (015 PR2)         |
| A228 | app/globals.css:2285 | `#23291e`   | bg       | `.run-banner`                              | colors.fill.olive            | 0.000    | equal     | tokenise  | fixed (015 PR2)         |

<!-- design:audit end -->

## What PR2 changed

- **Tokenised:** 211 of 228 hardcoded values in `app/globals.css`: 76 equal to a token and 135 close (colours, radii and durations).
- **Documented exceptions:** 17 uses of 16 colours, listed in DESIGN.md under "### Exceptions", each with a reason.
- **New tokens in DESIGN.md**, each with a role:
  - **text:** `light`, `soft`, `sage`, `quiet`, `subtle`, `accent`, `warning`, checked at 4.5:1 on the reading surfaces;
  - **fills:** `raised`, `strong`, `warm`, `danger`, and the olive fills `olive-deep`, `olive-dim`, `olive`, `olive-soft`, `olive-raised`, `olive-vivid`, `olive-strong`;
  - **borders:** `olive`, `strong`, `accent`, `accent-muted`, `warm`, `danger`;
  - **overlays:** shadows, `scrim`, `selection`, `highlight`, `primary-tint`;
  - **identity tints:** `identity-tint.*` for the persona card washes;
  - **radii:** `rounded.xs` (3px) and `rounded.2xl` (14px);
  - **component:** `alert-danger`.
- **The tint rule:** a background merges into a token only when it keeps its tint (OKLab chroma within 0.006). An olive fill merged into a grey is visible on a large area even when the distance is small. The first attempt did that to the chat composer and the selected sidebar row, which this rule and the `olive-dim` token fixed.
- **Visual change**, measured against PR1 screenshots of the library, editor, chat and Settings at 1280×800:
  - 5–13% of pixels change;
  - about 94% of those change by less than 4 of 255 per channel, which isn't visible;
  - the rest are antialiased edges where a radius moved by 1px (for example 11px to 12px on the composer).

  No colour moved by more than OKLab ΔE 0.03.

- **Accessibility:**
  - the breadcrumb separator is now `aria-hidden` (its exception is decorative);
  - `text.subtle` is `#848f79`, slightly lighter than the cluster's `#7e8875`. The e2e axe gate found the composer footer at 4.33:1 with the darker shade (the original `#7f8d71` was 4.55:1); it's now 4.73:1. Merging dim text into a shared shade must never lower contrast, so text shades round towards readable.
- **The check:** `pnpm design:check` now fails on any colour in `globals.css` that isn't a token or a documented exception.

## Review items

These are kept by hand; `pnpm design:audit` doesn't touch this section.

| id  | file                                                                                                                                                                                                                                                      | finding                                                                                   | fix                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| R01 | `components/persona-studio.tsx`                                                                                                                                                                                                                           | Three creation actions: "New room" (link to /rooms), "Quick create", "New persona" (#192) | US3, fixed (015 PR3)                                                    |
| R02 | `lib/persona-context.ts`                                                                                                                                                                                                                                  | `personaStyle()` overrides `--primary` and `--ring` with the persona's colour (#192)      | US3, fixed (015 PR3)                                                    |
| R03 | `components/library/quick-create-dialog.tsx`, `components/studio-sidebar.tsx`                                                                                                                                                                             | "Quick create" doesn't say what it does (#192)                                            | US3, fixed (015 PR3)                                                    |
| R04 | `components/studio-chat.tsx`, `components/chat/composer.tsx`, `components/chat/transcript.tsx`                                                                                                                                                            | Raw model id in the chat footer and kicker; uppercased in one place only (#193)           | US4, fixed (015 PR4)                                                    |
| R05 | `components/model-picker.tsx`, `lib/server/settings-service.ts`                                                                                                                                                                                           | The model picker shows upstream ids (#193)                                                | US4, fixed (015 PR4)                                                    |
| R06 | `components/chat/message-item.tsx`, `lib/chat/usage.ts`                                                                                                                                                                                                   | Token counts under every reply (#193)                                                     | US4, fixed (015 PR4)                                                    |
| R07 | `components/settings-panel.tsx`                                                                                                                                                                                                                           | Env-var names in Settings definitions and empty states (#193)                             | US4, fixed (015 PR4)                                                    |
| R08 | `components/research/start-run-form.tsx`                                                                                                                                                                                                                  | Tool slugs and "spends the service's credits" (#193)                                      | US4, fixed (015 PR4)                                                    |
| R09 | `lib/server/knowledge-service.ts`, `components/knowledge-panel.tsx`                                                                                                                                                                                       | Uploads can show a storage or hash-like name (#193)                                       | US4, fixed (015 PR4)                                                    |
| R10 | `components/studio-topbar.tsx`                                                                                                                                                                                                                            | Breadcrumb reads "Not found" on `/artifacts` and research routes (#194)                   | US5, fixed (015 PR5)                                                    |
| R11 | `components/chat/message-item.tsx`                                                                                                                                                                                                                        | "You" shown twice on owner messages (#194)                                                | US5, fixed (015 PR5)                                                    |
| R12 | `components/ui/tabs.tsx`, `components/studio-editor.tsx`                                                                                                                                                                                                  | Two editor tabs can look selected (#194)                                                  | US5, fixed (015 PR5)                                                    |
| R13 | `components/persona-studio.tsx`                                                                                                                                                                                                                           | "With updates" empty state uses search copy (#194)                                        | US5, fixed (015 PR5)                                                    |
| R14 | `components/persona-portability.tsx`                                                                                                                                                                                                                      | "Created" shown twice in Versions (#194)                                                  | US5, fixed (015 PR5)                                                    |
| R15 | `components/studio-shell.tsx`                                                                                                                                                                                                                             | Help says rooms are coming later (#194)                                                   | US5, fixed (015 PR5)                                                    |
| R16 | `components/studio-sidebar.tsx`, `.persona-nav`                                                                                                                                                                                                           | Persona rows wrap and get cut off (#194)                                                  | US5, fixed (015 PR5)                                                    |
| R17 | `components/research/research-list.tsx`                                                                                                                                                                                                                   | Delete button moves with title length (#194)                                              | US5, fixed (015 PR5)                                                    |
| R18 | `components/artifacts/artifacts-list.tsx`, `components/runs-inbox.tsx`                                                                                                                                                                                    | Filters: Apply button in one list, immediate in the other (#194)                          | US5, fixed (015 PR5)                                                    |
| R19 | `components/rooms/room-view.tsx`, `components/chat/message-item.tsx`                                                                                                                                                                                      | "Send" and "Discuss" unexplained; "View [persona] context" unclear (#194)                 | US5, fixed (015 PR5)                                                    |
| R20 | `components/studio-editor.tsx`, `lib/personas.tsx`                                                                                                                                                                                                        | New persona form has no hints; preset portrait as the starting avatar (#194)              | US5, fixed (015 PR5)                                                    |
| R21 | `app/(studio)/layout.tsx`, `components/persona-redirect.tsx`                                                                                                                                                                                              | Bare "Loading…" text instead of skeletons (#194)                                          | US5, fixed (015 PR5)                                                    |
| R22 | `components/studio-sidebar.tsx`, `components/studio-shell.tsx`                                                                                                                                                                                            | Workspace control and Account details open the same dialog (#194)                         | US5, fixed (015 PR5)                                                    |
| R23 | `components/research/start-run-form.tsx`                                                                                                                                                                                                                  | Start research disabled without saying why (#194)                                         | US5, fixed (015 PR5)                                                    |
| R24 | `app/layout.tsx`, `app/page.tsx`, `components/landing-page.tsx`                                                                                                                                                                                           | Two taglines; feature titles wrap to a lone word (#194)                                   | US5, fixed (015 PR5)                                                    |
| R25 | `components/persona-studio.tsx:34`                                                                                                                                                                                                                        | Hand-made plural: `${n} tools` ("1 tools")                                                | US5, fixed (015 PR5) (`plural()`)                                       |
| R26 | `components/research/run-view.tsx:39`                                                                                                                                                                                                                     | Hand-made plural: `(${n} results)` ("1 results")                                          | US5, fixed (015 PR5) (`plural()`)                                       |
| R27 | `components/schedules-panel.tsx:467`                                                                                                                                                                                                                      | Hand-made plural: `of {maxRuns} runs` ("of 1 runs")                                       | US5, fixed (015 PR5) (`plural()`)                                       |
| R28 | `components/memory-panel.tsx:45`                                                                                                                                                                                                                          | Raw ISO date (`iso.slice(0, 10)`, for example "2026-11-25")                               | US5, fixed (015 PR5) (`formatDate()`)                                   |
| R29 | `components/runs-inbox.tsx:24`, `components/schedules-panel.tsx:89`, `components/chat/run-banner.tsx:24`, `components/chat/schedule-proposal-card.tsx:45`, `components/rooms/run-panel.tsx:169`, `components/artifacts/artifacts-list.tsx` (`formatWhen`) | Six separate date formatters                                                              | US5, fixed (015 PR5) (`formatDate()` and `formatDateTime()`)            |
| R30 | `app/globals.css` (audit)                                                                                                                                                                                                                                 | Much text at 8–10px (28 rules at 10px, 21 at 9px, 7 at 8px)                               | Reviewed in US5: left as is; a follow-up (below the `micro` 10px token) |
