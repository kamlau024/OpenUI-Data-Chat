# Change log

Every deployed version of [OpenUI Data Chat](https://openui-data-chat.vercel.app), newest first. A version is `v1.0.0` plus the number of the newest pull request it brings in, so pull request #N ships as `v1.0.0.N`. Each new release gets its own section at the top of this file.

## v1.0.0.8 (2026-12-19)

This release brought in one pull request ([#8](https://github.com/kamlau024/OpenUI-Data-Chat/pull/8)). It came from testing big dashboard requests, such as sales against review scores by category and state over time.

- **Failed queries are retried.** When some of the queries for a dashboard failed, the model used to write the answer straight away without that data, leaving steps unused. Now, after a step with a failed query, the next step must query again. The last step still writes the answer.
- **No more empty cards.** A card whose data the model never wrote used to show only its title. Once an answer is finished, such cards are left out.
- **Charts the model misnamed now show.** When the model listed one name in the layout (`stateTrendCard`) but wrote the chart under another (`stateTrendChart`), the chart never appeared. Finished answers now put such charts back where they belong.
- **Trend lines carry the right names.** A query that numbered its columns (`state_1_sales` … `state_5_sales`) let the model guess which state each one was, and it guessed wrong. Results with numbered columns are now sent back to the model, which reruns the query with each column named after what it holds. Numbers that mean a time (`q1_sales`) or a year (`sales_2017`) are still fine.
- **Placeholder zeros get fixed.** A dashboard could show R$ 0 for every month when the model filled a table with zeros instead of querying it. The server now checks each finished answer. If it uses data it never wrote, or a list of numbers that are all 0, and there are steps left, the model goes back once to query and rewrite. The rewrite replaces the first answer on screen. An answer that broke or was cut off is never redone, and if the redo is cut off, the first answer is shown again. Langfuse records why each answer was redone.
- **Release notes have their own file.** They moved from the README to this change log.

## v1.0.0.7 (2026-12-19)

This release brought in one pull request ([#7](https://github.com/kamlau024/OpenUI-Data-Chat/pull/7)).

- **Resizable side panels.** Drag the edge of the chat list or the "How this was answered" panel to make it wider or narrower, or focus the edge and use the arrow keys. Double-click the edge to reset it. The chat column always keeps at least 360px.
- **Collapsible side panels.** The two panel icons in the header hide and show the panels. On phones they still open the panels as drawers.
- **Remembered per browser.** Panel widths and whether each panel is hidden are saved in this browser and come back on your next visit.
- **A running log of how each answer was made.** The right panel keeps every answer's queries, oldest first, each under its question, instead of showing only one. Scroll the chat back to an earlier answer and the panel scrolls to its queries. Scrolling the panel doesn't move the chat. A new question makes the panel follow the new answer.
- **Tables no longer vanish.** When the model wrote a table's rows in the wrong form, the whole table dropped out of the answer with a console error. The table now draws those rows, and the model is shown the right form.

## v1.0.0.6 (2026-12-19)

This release brought in two pull requests ([#5](https://github.com/kamlau024/OpenUI-Data-Chat/pull/5) and [#6](https://github.com/kamlau024/OpenUI-Data-Chat/pull/6)).

- **No made-up chart data.** Asking for the same dashboard twice in one chat could draw flat R$ 0 trend lines: the model reused the cut-down results kept from the earlier answer and filled the gaps with zeros. Cut-down results now say they are only a sample, and the model runs its queries again instead of reusing them.
- **Dashboards survive failed queries.** The model is told what SQL this app can't run (`PIVOT … IN (subquery)`, JSON functions, `to_char`, `initcap`), to write one simple query per chart or table, and to run independent queries together. A failed query is fixed and run again, with 6 steps per answer instead of 5. If queries still fail, the answer says so and suggests a simpler question, instead of drawing empty charts or claiming it can't reach the data. In testing, 24 of 24 dashboards drew their charts.
- **Big KPI numbers.** `Text` now also takes the sizes `xl`, `2xl` and `3xl`, which the model writes for a headline number. They used to cause a parser error and show the number at normal size; now they draw as large as a `Title`.
- **Release notes and screenshots match the version.** This README and the screenshots are updated in the same pull request that sets the version, so they always match what is deployed.

## v1.0.0.4 (2026-12-18)

This release brought in two pull requests ([#3](https://github.com/kamlau024/OpenUI-Data-Chat/pull/3) and [#4](https://github.com/kamlau024/OpenUI-Data-Chat/pull/4)).

- **Charts drawn with Recharts.** Bars highlight the leader and show an average line, horizontal bars take over when names are long or there are many of them, and pie slices are labelled with their share. A **Charts: Recharts | OpenUI** switch in the header (in the Chats drawer on phones) lets you compare the two styles, and your choice is remembered in this browser. Ratings record which style you saw.
- **Money in charts.** `Chart` takes a new format, `"currency"`, so axes and labels read R$ 1.26M and hover cards R$ 1,258,681.
- **Trends per state or category.** The model charts the top 5 groups, one line each, from a single pivoted query, instead of handing back rows the chart can't use.
- **Dashboards finish.** A request for a full dashboard used to run out of room halfway: the layout arrived but the data didn't, leaving empty cards. Answers now have more room, the model keeps dashboards to four charts or tables with rounded numbers, and the last step is always kept for writing.
- **No blank answers.** If the model replies in plain sentences instead of OpenUI Lang, the sentences are shown instead of nothing.
- **Chats don't get stuck.** A saved tool call with an unexpected name used to make every later question in that chat fail. It is now dropped (and logged) instead.
- **More room on wide screens.** The chat column and both side panels are wider at 1536px and up.
- **Evals.** Two new cases: monthly sales per state, and the full dashboard, which fails if any chart or table is missing its data.
