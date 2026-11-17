# Third-Party Notices

GraphOrrery is licensed under the AGPL-3.0 (see `LICENSE`). It includes code adapted from graphify and depends on the
open-source packages below, fetched by `npm install`; the browser build bundles them. All are permissive and
compatible with the AGPL-3.0. Each package's full license text ships inside it under `ui/node_modules/<package>/` and
must accompany any distributed build. This file is generated from the installed packages by `npm run notices` (in
`ui/`).

## graphify — code adapted into GraphOrrery

- Project: https://github.com/Graphify-Labs/graphify (graphify 0.9.23, Python package `graphifyy`)
- License: **MIT**
- Adapted: `ui/src/search/graphifyQuery.ts` (the `graphify query` search — query terms and stopwords, IDF scoring,
  seed picking, context filters, BFS / DFS, the text answer) and `ui/src/model/godNodes.ts` (the god-node ranking),
  ported to TypeScript from `graphify/serve.py` and `graphify/analyze.py`.

```
MIT License

Copyright (c) 2026 Safi Shamsi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## npm packages (77)

| Package | Version | License | Copyright | Project |
|---|---|---|---|---|
| `@codemirror/autocomplete` | 6.20.4 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/autocomplete |
| `@codemirror/commands` | 6.11.1 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/commands |
| `@codemirror/lang-angular` | 0.1.4 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-angular |
| `@codemirror/lang-cpp` | 6.0.3 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-cpp |
| `@codemirror/lang-css` | 6.3.1 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-css |
| `@codemirror/lang-go` | 6.0.1 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-go |
| `@codemirror/lang-html` | 6.4.12 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/lang-html |
| `@codemirror/lang-java` | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-java |
| `@codemirror/lang-javascript` | 6.2.5 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-javascript |
| `@codemirror/lang-jinja` | 6.0.1 | MIT | Copyright (C) 2025 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/lang-jinja |
| `@codemirror/lang-json` | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-json |
| `@codemirror/lang-less` | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-less |
| `@codemirror/lang-liquid` | 6.3.3 | MIT | Copyright (C) 2018-2023 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/lang-liquid |
| `@codemirror/lang-markdown` | 6.5.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/lang-markdown |
| `@codemirror/lang-php` | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-php |
| `@codemirror/lang-python` | 6.2.1 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-python |
| `@codemirror/lang-rust` | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-rust |
| `@codemirror/lang-sass` | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-sass |
| `@codemirror/lang-sql` | 6.10.0 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-sql |
| `@codemirror/lang-vue` | 0.1.3 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-vue |
| `@codemirror/lang-wast` | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-wast |
| `@codemirror/lang-xml` | 6.1.0 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-xml |
| `@codemirror/lang-yaml` | 6.1.3 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/lang-yaml |
| `@codemirror/language` | 6.13.1 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/language |
| `@codemirror/language-data` | 6.5.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/codemirror/language-data |
| `@codemirror/legacy-modes` | 6.5.5 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/legacy-modes |
| `@codemirror/lint` | 6.9.8 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/lint |
| `@codemirror/state` | 6.7.6 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/state |
| `@codemirror/streamparser` | 6.0.0 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/streamparser |
| `@codemirror/view` | 6.43.15 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/codemirror/view |
| `@ladybugdb/wasm-core` | 0.22.3 | MIT | Copyright (c) 2022-2025 Kùzu Inc. | https://github.com/LadybugDB/ladybug |
| `@lezer/common` | 1.5.5 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/common |
| `@lezer/cpp` | 1.1.6 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/cpp |
| `@lezer/css` | 1.3.9 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/css |
| `@lezer/go` | 1.0.1 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/lezer-parser/go |
| `@lezer/highlight` | 1.2.5 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/highlight |
| `@lezer/html` | 1.3.13 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/lezer-parser/html |
| `@lezer/java` | 1.1.5 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/java |
| `@lezer/javascript` | 1.5.6 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/javascript |
| `@lezer/json` | 1.0.3 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin>, Arun Srinivasan <rulfzid@gmail.com>, and others | https://github.com/lezer-parser/json |
| `@lezer/lr` | 1.4.12 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/lr |
| `@lezer/markdown` | 1.8.1 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/markdown |
| `@lezer/php` | 1.0.6 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/php |
| `@lezer/python` | 1.1.19 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/python |
| `@lezer/rust` | 1.0.3 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/lezer/rust |
| `@lezer/sass` | 1.1.0 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/lezer-parser/sass |
| `@lezer/xml` | 1.0.6 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/lezer-parser/xml |
| `@lezer/yaml` | 1.0.4 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijnh@gmail.com> and others | https://github.com/lezer-parser/yaml |
| `@marijn/find-cluster-break` | 1.0.4 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijn@haverbeke.berlin> | https://code.haverbeke.berlin/marijn/find-cluster-break |
| `callsites` | 3.1.0 | MIT | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) | sindresorhus/callsites |
| `crelt` | 1.0.7 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> | https://code.haverbeke.berlin/marijn/crelt |
| `d3-binarytree` | 1.0.2 | MIT | Copyright (c) 2017 Vasco Asturiano | https://github.com/vasturiano/d3-binarytree |
| `d3-dispatch` | 3.0.2 | ISC | Copyright 2010-2026 Mike Bostock | https://github.com/d3/d3-dispatch |
| `d3-force-3d` | 3.0.6 | MIT | Copyright (c) 2017 Vasco Asturiano | https://github.com/vasturiano/d3-force-3d |
| `d3-octree` | 1.1.0 | MIT | Copyright (c) 2017 Vasco Asturiano | https://github.com/vasturiano/d3-octree |
| `d3-quadtree` | 3.0.2 | ISC | Copyright 2010-2026 Mike Bostock | https://github.com/d3/d3-quadtree |
| `d3-timer` | 3.0.2 | ISC | Copyright 2010-2026 Mike Bostock | https://github.com/d3/d3-timer |
| `debug` | 4.4.3 | MIT | Copyright (c) 2014-2017 TJ Holowaychuk <tj@vision-media.ca> | https://github.com/debug-js/debug |
| `esm` | 3.2.25 | MIT | see `ui/node_modules/esm/LICENSE` | standard-things/esm |
| `is-observable` | 2.1.0 | MIT | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) | sindresorhus/is-observable |
| `js-tokens` | 4.0.0 | MIT | Copyright (c) 2014, 2015, 2016, 2017, 2018 Simon Lydell | lydell/js-tokens |
| `launch-editor` | 2.14.2 | MIT | Copyright (c) 2017-present, Yuxi (Evan) You | https://github.com/vitejs/launch-editor |
| `loose-envify` | 1.4.0 | MIT | Copyright (c) 2015 Andres Suarez <zertosh@gmail.com> | https://github.com/zertosh/loose-envify |
| `ms` | 2.1.3 | MIT | Copyright (c) 2020 Vercel, Inc. | vercel/ms |
| `observable-fns` | 0.6.1 | MIT | Copyright (c) 2019 Andy Wermke | https://github.com/andywer/observable-fns |
| `picocolors` | 1.1.1 | ISC | Copyright (c) 2021-2024 Oleksii Raspopov, Kostiantyn Denysov, Anton Verinov | alexeyraspopov/picocolors |
| `react` | 18.3.1 | MIT | Copyright (c) Facebook, Inc. and its affiliates. | https://github.com/facebook/react |
| `react-dom` | 18.3.1 | MIT | Copyright (c) Facebook, Inc. and its affiliates. | https://github.com/facebook/react |
| `scheduler` | 0.23.2 | MIT | Copyright (c) Facebook, Inc. and its affiliates. | https://github.com/facebook/react |
| `shell-quote` | 1.12.0 | MIT | Copyright (c) 2013 James Halliday (mail@substack.net) | http://github.com/ljharb/shell-quote |
| `style-mod` | 4.1.4 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://code.haverbeke.berlin/marijn/style-mod |
| `threads` | 1.7.0 | MIT | Copyright (c) 2019 Andy Wermke | https://github.com/andywer/threads.js |
| `three` | 0.187.0 | MIT | Copyright © 2010-2026 three.js authors | https://github.com/mrdoob/three.js |
| `tiny-worker` | 2.3.0 | BSD-3-Clause | Copyright (c) 2019, Jason Mulligan | https://github.com/avoidwork/tiny-worker |
| `uuid` | 11.1.1 | MIT | Copyright (c) 2010-2020 Robert Kieffer and other contributors | https://github.com/uuidjs/uuid |
| `w3c-keyname` | 2.2.8 | MIT | Copyright (C) 2016 by Marijn Haverbeke <marijn@haverbeke.berlin> and others | https://github.com/marijnh/w3c-keyname |
| `yaml` | 2.9.1 | ISC | see `ui/node_modules/yaml/LICENSE` | https://github.com/eemeli/yaml |
