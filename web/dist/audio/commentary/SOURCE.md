# 赛事解说音源

当前第三号普通话短波录音的说话内容与比赛事件无关，因此不再作为正常圈次播报。游戏仅保留从其末尾提取的非语言短波沙沙声 `radio-static-tail.mp3`，用于玩家做出错误选择后的异常电台反馈。

v114 起正常赛事信息改用内容完全对应的普通话神经语音，并保留同步字幕：

- `race-director-clear.mp3`：比赛开始与晴朗路况。
- `lap-director-clear.mp3`：新圈开始与观察提示。
- `weather-director-clear.mp3`：天气异常圈的错误傍晚/晴天播报。
- 发音人：Microsoft `zh-CN-YunxiNeural`，语速 -6%，音高 -2Hz。
- 不叠加短波滤镜或失真；播放时自动压低车辆声。沙沙声只在玩家判断错误后出现。

中文播报由开源 Piper TTS 本地生成，正式临时播报使用 `zh_CN-huayan-x_low`；五声线试听页同时使用 `zh_CN-huayan-medium` 并制作不同赛事播报处理版本。

- 模型仓库：`rhasspy/piper-voices`
- 模型许可：MIT
- 运行时：Piper TTS
- 游戏只加载导出的 WAV，不依赖网络或 TTS 运行时。
