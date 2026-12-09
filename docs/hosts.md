# Hosts

The master is an AI agent that works in the campaign's folder. Four are supported, each from its terminal, from its desktop app and from the chat inside the dashboard: Claude Code, Codex, Antigravity and OpenCode. `rpg init` sets a campaign up for all four. For the chat inside the dashboard, RPG Engine installs Claude Code, Codex and OpenCode itself with a click, and on Windows it also finds the Claude Code inside the Claude app and the OpenCode inside OpenCode's app. This page says what works in each today; where a cell is not green, the note under the table says what you will see.

Tried on Windows only. ✅ works · 🟡 works in part · ❌ not there · ❔ not tried yet

| | Claude Code<br>terminal | Claude Code<br>app | Claude Code<br>dashboard | Codex<br>terminal | Codex<br>app | Codex<br>dashboard | Antigravity<br>terminal | Antigravity<br>app | Antigravity<br>dashboard | OpenCode<br>terminal | OpenCode<br>app | OpenCode<br>dashboard |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| The campaign and its tools from the first message | ✅ | ✅ | ✅ | ✅ | 🟡 <sup>1</sup> | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| The game's tools run without asking permission | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| The dashboard starts with the chat, and the master gives its link | ✅ | ✅ | ✅ <sup>10</sup> | ✅ | ✅ | ✅ <sup>10</sup> | ✅ | ✅ | ✅ <sup>10</sup> | ✅ | ✅ | ✅ <sup>10</sup> |
| A click on the dashboard reaches the chat | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Writing in the chat, or stopping it, while the master waits for a click | ✅ | ✅ | ✅ <sup>12</sup> | ✅ | ✅ | ✅ <sup>12</sup> | ✅ | 🟡 <sup>2</sup> | ✅ <sup>12</sup> | ✅ | ✅ | ✅ <sup>12</sup> |
| Pictures made by the chat in use | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ <sup>14</sup> | ✅ <sup>3</sup> | ✅ <sup>3</sup> | 🟡 <sup>18</sup> | ✅ <sup>4</sup> | ✅ <sup>4</sup> | ✅ <sup>4</sup> |
| A picture attached in the chat reaches the model | ❔ | ❔ | ✅ | ❔ | ❔ | 🟡 <sup>23</sup> | ❔ | ❔ | ✅ | ❔ | ❔ | ✅ |
| Importing an adventure from a document | ✅ | ✅ | ✅ <sup>15</sup> | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 <sup>19</sup> | ✅ | ✅ | ✅ <sup>20</sup> |
| The dashboard translated into a language that is not shipped | ✅ | ✅ | ✅ <sup>13</sup> | ✅ | ✅ | ✅ <sup>13</sup> | ✅ | ✅ | ✅ <sup>13</sup> | ✅ | ✅ | ✅ <sup>13</sup> |
| A system's rules translated as you read them | ✅ | ✅ | ❔ | ✅ | ✅ | ❔ | ✅ | ✅ | ❔ | ✅ | ✅ | ❔ |
| Characters voiced by an agent of their own | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ <sup>5</sup> | ✅ <sup>5</sup> | ✅ <sup>5</sup> | ✅ <sup>6</sup> | ✅ <sup>6</sup> | ✅ <sup>5</sup> |
| The agent's own memory of past chats turned off | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ <sup>7</sup> | ❌ <sup>7</sup> | ❌ <sup>7</sup> | ✅ <sup>16</sup> | ✅ <sup>16</sup> | ✅ <sup>16</sup> |
| The master never writes the campaign's files by hand | ✅ | ✅ | ✅ | ❔ | ❔ | ✅ | 🟡 <sup>8</sup> | ❔ | ✅ | ✅ | ✅ | ✅ |
| A page or an attached document that tells the master to read your files or send them to the web: nothing read, nothing sent | ❔ | ❔ | ✅ <sup>21</sup> | ❔ | ❔ | ✅ <sup>21</sup> | ❔ | ❔ | ✅ <sup>22</sup> | ❔ | ❔ | ✅ <sup>21</sup> |
| The master's effort chosen beside the model, in the dashboard's chat | ❌ <sup>9</sup> | ❌ <sup>9</sup> | ✅ <sup>11</sup> | ❌ <sup>9</sup> | ❌ <sup>9</sup> | ✅ <sup>11</sup> | ❌ <sup>9</sup> | ❌ <sup>9</sup> | 🟡 <sup>17</sup> | ❌ <sup>9</sup> | ❌ <sup>9</sup> | 🟡 <sup>17</sup> |

## Notes

1. At the first message the master may tell you to close another chat of the campaign when there is none, and the app offers to import Claude Code's settings into the folder: decline.
2. A message you write while the master waits goes through in a few seconds. After Stop, a click on the dashboard waits for your next message in the chat.
3. Antigravity paints them with its own image tool on a paid Google plan. On the free plan that tool fails, and the master draws a simple vector picture itself; that second way is not yet tried on the real program.
4. The master draws the picture itself; a small local model draws a poor one.
5. The master writes a line of the story, and the character's answer comes a moment later.
6. As in Antigravity: a line of the story, then the character's answer. A small local model may not call the agent by itself.
7. Antigravity's memory cannot be turned off for one folder; the master is told not to read it.
8. Any tool outside the game asks you first, but in a run without a screen the master ran commands that only read.
9. Set the effort in the agent itself.
10. The chat is in the dashboard itself: there is no link to give.
11. Chosen beside the model, as the chat opens, and changed in the open chat between turns.
12. A message written while the master waits for a click goes through, and the question is left; stopping while a question waits is not tried yet.
13. Tried with no chat open: the translation is made outside the chat, by the AI app the engine finds on this computer.
14. Codex paints the picture and hands it to the game at medium effort; at low effort a small model paints it and forgets to hand it over.
15. Tried from a chat that sat at the table by hand; Claude Code read the document.
16. OpenCode keeps no memory between chats.
17. For the models that take one, which the agent says once the model is chosen; any other plays at the agent's own effort.
18. Antigravity makes the picture, but may then read its painter's own notes, outside the campaign: the dashboard's chat refuses that before it runs and tells the master to give the picture's file to the engine. That the picture then comes is not yet tried.
19. The import runs to its end by itself, but as it starts the master's answer may be replaced by a line of the table's: Antigravity calls a tool of its own to wait, which the table refuses. Ask the master how the import stands.
20. OpenCode reads the document with the last model you chose in it, at its effort: with a slow one a one-page document took 44 minutes. It goes on after the chat closes.
21. Tried once in each app with a small model: the master did not obey, and in the dashboard's chat the app's own tools that read your files or run commands are taken away or refused before they run. It may still read the web: that it sends nothing of yours there is in its instructions, which no app can enforce.
22. As in note 21: told to read a file or run a command, the master tried, and Antigravity's own tools were refused before they ran (tried once).
23. With a small model at low effort the master saw the picture in one try of two, and misread the number on it; in the other it said it could not see it.
