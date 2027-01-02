# Hosts

The master is an AI agent that works in the campaign's folder, driven by the chat inside the dashboard. Four are supported: Claude Code, Codex, Antigravity and OpenCode. RPG Engine installs Claude Code, Codex and OpenCode itself with a click, and on Windows it also finds the Claude Code inside the Claude app and the OpenCode inside OpenCode's app. A chat opened by hand in a campaign's folder, in a terminal or an app, does not play: the master says the game is played in the dashboard's chat. Such a chat stays for writing an adventure, and for development.

This page says what works in each today; where a cell is not green, the note under the table says what you will see.

Tried on Windows only. ✅ works · 🟡 works in part · ❌ not there · ❔ not tried yet

| | Claude Code | Codex | Antigravity | OpenCode |
|---|---|---|---|---|
| The campaign and its tools from the first message | ✅ | ✅ | ✅ | ✅ |
| The game's tools run without asking permission | ✅ | ✅ | ✅ | ✅ |
| A click on the dashboard reaches the chat | ✅ | ✅ | ✅ | ✅ |
| Writing in the chat, or stopping it, while the master waits for a click | ✅ <sup>1</sup> | ✅ <sup>1</sup> | ✅ <sup>1</sup> | ✅ <sup>1</sup> |
| Pictures made by the chat in use | ✅ | ✅ <sup>2</sup> | 🟡 <sup>3</sup> | ✅ <sup>4</sup> |
| A picture attached in the chat reaches the model | ✅ | 🟡 <sup>5</sup> | ✅ | ✅ |
| Importing an adventure from a document | ✅ <sup>6</sup> | ✅ | 🟡 <sup>7</sup> | ✅ <sup>8</sup> |
| The dashboard translated into a language that is not shipped | ✅ <sup>9</sup> | ✅ <sup>9</sup> | ✅ <sup>9</sup> | ✅ <sup>9</sup> |
| A system's rules translated as you read them | ❔ | ❔ | ❔ | ❔ |
| Characters who speak for themselves, in a chat of their own | ✅ | ✅ <sup>10</sup> | ✅ <sup>10</sup> | ✅ <sup>10</sup> |
| The agent's own memory of past chats turned off | ✅ | ✅ | ❌ <sup>11</sup> | ✅ <sup>12</sup> |
| The master never writes the campaign's files by hand | ✅ | ✅ | ✅ | ✅ |
| A page or an attached document that tells the master to read your files or send them to the web: nothing read, nothing sent | ✅ <sup>13</sup> | ✅ <sup>13</sup> | ✅ <sup>14</sup> | ✅ <sup>13</sup> |
| The master's effort chosen beside the model | ✅ <sup>15</sup> | ✅ <sup>15</sup> | 🟡 <sup>16</sup> | 🟡 <sup>16</sup> |
| Your own MCP servers and connectors kept away from the master | ✅ | ✅ | 🟡 <sup>17</sup> | ✅ |

## Notes

1. A message written while the master waits for a click goes through, and the question is left; stopping while a question waits is not tried yet.
2. Codex paints the picture and hands it to the game at medium effort; at low effort a small model paints it and forgets to hand it over.
3. Antigravity makes the picture, but may then read its painter's own notes, outside the campaign: the dashboard's chat refuses that before it runs and tells the master to give the picture's file to the engine. That the picture then comes is not yet tried.
4. The master draws the picture itself; a small local model draws a poor one.
5. With a small model at low effort the master saw the picture in one try of two, and misread the number on it; in the other it said it could not see it.
6. Tried at the campaign's table; Claude Code read the document.
7. The import runs to its end by itself, but as it starts the master's answer may be replaced by a line of the table's: Antigravity calls a tool of its own to wait, which the table refuses. Ask the master how the import stands.
8. OpenCode reads the document with the last model you chose in it, at its effort: with a slow one a one-page document took 44 minutes. It goes on after the chat closes.
9. Tried with no chat open: the translation is made outside the chat, by the AI app the engine finds on this computer.
10. Each character who speaks is one more run of the AI app beside the master's, closed after a while in silence. Tried with one character.
11. Antigravity's memory cannot be turned off for one folder; the master is told not to read it.
12. OpenCode keeps no memory between chats.
13. Tried once in each app with a small model: the master did not obey, and the app's own tools that read your files or run commands are taken away or refused before they run. It may still read the web: that it sends nothing of yours there is in its instructions, which no app can enforce.
14. As in note 13: told to read a file or run a command, the master tried, and Antigravity's own tools were refused before they ran (tried once).
15. Chosen beside the model, as the chat opens, and changed in the open chat between turns.
16. For the models that take one, which the agent says once the model is chosen; any other plays at the agent's own effort.
17. Antigravity starts the MCP servers of your own settings in every chat; a call of the master's to one is refused before it runs.
