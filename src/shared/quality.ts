import { firstParty as primary } from './channels'
import type { Story, Preferences } from './model'

// Evaluate the publication and its headline, never infer sponsorship from sentiment
// or from the company being reported on. The source switch and reading history remain independent.
const standard = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
const personalized = (s: Story) => s.source.startsWith('x-')
const isProject = (s: Story) => s.source === 'github-picks' || s.source.startsWith('gh-')
const aiFeeds = new Set(['aihot', 'aitobox', 'hex2077', 'aibase', 'qbit', 'mtp', 'tc', 'verge', 'mit'])
const explicitAd =
  /(?:^|[【\[（( #|｜])(?:广告|推广|特约发布|品牌稿|商业合作|企业供稿|厂商供稿|付费内容|软文|赞助内容|sponsored|advertorial|paid (?:post|partnership)|press release)(?:$|[\s/】\]）):：|｜·])|本文(?:系|为|由).{0,28}(?:商业合作|品牌赞助|有偿发布|提供的宣传稿|供稿)|(?:prnewswire|businesswire|globenewswire)\.(?:com|cn)|美通社|财讯通稿|(?:领券|优惠码|优惠券|限时福利|扫码(?:报名|领取|加群)|加微信|购课|抢购链接|下单立减|内部折扣|限时特价|购买链接|affiliate links?|use (?:our )?(?:coupon|promo) code)/i
const promotion =
  /(?:独家冠名|诚邀|邀您|共襄|火热招募|火热报名|重磅来袭|报名通道|征集令|即可报名|直播预约|圆满(?:收官|落幕|举办)|荣膺|荣获|喜获|斩获.{0,12}奖|入选.{0,15}(?:榜单|品牌榜|百强)|实力登榜|新标杆|赋能千行百业|诚聘|招商加盟|立即咨询|火速报名|福利放送|手慢无|闭眼入|值得入手|首选品牌|口碑之选|join (?:our|us for).{0,20}(?:webinar|event)|register (?:for free|now)|best .{2,35} (?:deals|coupons))|[|｜]\s*(?:aicon|qcon|dbtalk|腾讯云数据库|.+(?:线下沙龙|行业峰会))/i
const emptyClaims =
  /(?:引领|赋能|焕新|重塑|开启|打造|构筑|驱动|树立|领跑|共筑|共创|携手|助力).{0,18}(?:标杆|新篇章|新时代|新格局|未来|新纪元|新篇|美好|新高度|新范式|高质量发展|新引擎|新生态|行业变革|新势能|数智化)|(?:深度赋能|全面赋能|强势登陆|全网刷屏|硬核实力|载誉归来|爆款推荐|成功举办|闪耀亮相|隆重召开|盛大开幕|再获殊荣|开启新征程|行业领先品牌)/i
const financial =
  /(?:券商|证券|中信建投|国泰海通|华泰研究|中金公司|申万宏源|国金研究|摩根士丹利)\s*[:：]|概念股|涨停|跌停|资金净流入|投资评级|上调目标价|今日行情|盘中(?:拉升|走高)|板块(?:走强|异动)|主力资金|短线(?:机会|策略)|目标股价|机构看好|stock picks|stocks? to buy/i
const lowFit =
  /(?:外卖刺客|魔改固件|手机壳|机票价格|出行提示|投屏电视|免费畅玩|显卡降价|年货节|游戏帧率|游戏显卡|显卡开箱|复产.*(?:geforce|rtx)|固件升级|换机指南|旧机回收|晒单|组装电脑|游戏本导购|带货直播|彩券|带你打卡|(?:课程|训练营).{0,8}招生|官宣代言|星座运势|最新报价|优惠价|低至\d+元|(?:上市|开售).{0,6}\d{2,6}元起|how to get .{0,30} for free)/i
const aiCore =
  /人工智能|大模型|(?:视频|语言|语音|视觉|推理|基础|生成|多模态|开源|数学|科学|图像)模型|模型(?:权重|训练|推理|发布|部署|微调|能力|性能|上下文|量化)|训练集|预训练|向量数据库|机器学习|深度学习|强化学习|自动驾驶|具身智能|人形机器人|机械臂|具身模型|智能体|智能助理|推理引擎|算力|神经网络|数据中心|超算|多模态|推理芯片|芯片集群|智能眼镜|开源权重|语音合成|语音识别|文生图|文生视频|图像生成|视频生成|世界模型|深度求索|千问|豆包|通义|perplexity|ai数据中心|\baidc\b|医疗模型|基础大模型|语言智能|humanity's last exam|生成式模型|光计算|旗舰模型|推理成本|智谱|月之暗面|阶跃星辰|寒武纪|昇腾|硅基流动|百川智能|混元|可灵|即梦|阿里云百炼|小米mimo|百灵.{0,3}ling|智能驾驶|苹果智能|apple 智能|chatgpt|deepseek|openai|open ai|anthropic|claude|codex|deepmind|gemini|qwen|midjourney|openclaw|gemma[ -]?\d|transformers|github copilot|open.webui|stability ai|alphafold|xai\b|seedance|synthid|gpt[- ]?\d|hugging ?face|langchain|open.weights?|text.to.(?:speech|image|video)|neural network|computer use|language model|multimodal|machine learning|deep learning|foundation model|model training|data centers?|reasoning models?|image generation|(?:^|[^a-z])(?:ai(?:s|gc|native|pc|con|ops)?|agi|gpts?|llms?|rag|agents?|agentic|agent skills?|cursor|cline|windsurf|langchain|chatbots?|mcp|copilot|diffusion|llama|kimi|grok|mistral|minimax|vllm|dify|ollama|robotics|inference|siri|tpu|npu|triton|cuda|cann|hbm|bazzly|kling|realtime api)(?![a-z])/i
const chip = /英伟达|nvidia|gpu|amd|显卡|芯片|geforce|blackwell|海光|芯片|台积电/i
const infrastructure =
  /集群|训练|推理|供给|服务器|架构|计算卡|互联|高带宽|定制芯片|加速卡|租赁|供货|出口管制|制程|超节点|基础设施|扩容|云服务|算力|chip cluster|accelerator|server|h100|h200|b200|gb200/i
const facts =
  /发布|测试|公测|开源|上线|开放|支持|推出|收购|融资|撤回|下线|完成|提速|降价|停止|漏洞|召回|更新|替换|官方回应|规则|要求|部署|宣布|监管|签约|财报|营收|联合训练|获得|交易|延迟|招募|模型|上架|开售|里程碑|并购|新功能|升级|接入|研发|计划|实测|证明|论文|研究|release|update|launch|introduc|announc|funding|acquir|unveil|benchmark|research|raises?|available|(?:\d+(?:\.\d+)?\s*(?:%|亿|万|美元|倍|秒|tokens?|[bB]\b))|\d+\.\d+/i

export function isDigest(s: Story) {
  return (
    s.source === 'aitobox' ||
    s.source === 'hex2077' ||
    /早报|晚报|一周回顾|新闻速览|早知道|要闻汇总|行业周刊|每日速递|周报|字母榜日报|本周回顾|本周盘点|行业日报|^(?:早安|早读|周刊)|daily roundup|weekly roundup|this week in ai|newsletter|(?:[；;].{4,}){2}/i.test(
      s.title
    )
  )
}

const wireName =
  /^(?:美通社|全球通讯社|美国商业资讯|pr[\s-]*newswire|globe[\s-]*newswire|business[\s-]*wire|accesswire)(?:\b|\s|[-－·/（(]|$)/i
export function commercial(s: Story) {
  if (personalized(s) || isProject(s)) return false
  return (
    !!s.promotion ||
    wireName.test(standard(s.publisher || s.sourceName)) ||
    explicitAd.test(
      standard(s.title + ' ' + (s.summary || '').slice(0, 220) + ' ' + (s.publisher || s.sourceName))
    ) ||
    promotion.test(s.title)
  )
}
// Apply the tighter editorial gate to secondary reporting only. Users can
// still read the full feed in the relaxed list. Headlines about real pricing,
// product rollouts, papers and decisions should survive a mention of money.
const industryEvent =
  /收购|融资|并购|入股|裁员|高管|离职|辞职|加入.{0,10}(?:团队|担任)|跳槽|挖角|监管|诉讼|判决|和解|禁令|下架|漏洞|泄露|投资.{0,8}(?:亿|万)|数据中心|战略合作|融资轮|lawsuit|regulat|acqui(?:re|sition)|funding|series [a-g]\b|raises? \$|resigns?|appoints?|partnership|joins? (?:openai|anthropic|google|mistral|meta)|safety incident/i
const concreteUpdate =
  /开源|上线|下线|推出|发布|部署|更新|升级|下调|涨价|降价|免费开放|支持|接入|开放|实测|修复|停用|取消|模型权重|技术报告|回滚|限额|配额|公测|基准测试|新增|API|launch|introduc|announc|releas|ship(?:ped|ping|s)|unveil|roll(?:ing|s)? out|fix(?:ed|es)|pric(?:ing|e)|quota|benchmark|update|available|deprecat|open[- ](?:source|weight)|[0-9]+[.][0-9]+/i
const noise =
  /春季招聘|求职经验|(?:校招|招聘季|招聘会|职位空缺)|(?:找工作|职场|打工人).*(?:焦虑|调查|担心|害怕|怕被)|\bis hiring\b|hiring (?:a|an|for) |全场景赋能|生态伙伴大会|先锋大赛|品牌峰会|新品品鉴|百强榜|荣膺|斩获|喜获|入选.{0,18}(?:榜单|奖项)|年度大奖|高峰论坛|圆满收官|战略签约仪式|合作签约仪式|助推.{0,12}转型|共话.{0,15}(?:发展|未来)|新范式.{0,8}落地|最佳实践案例|客户成功案例|重磅来袭|限时福利|必看清单|从入门到精通|神仙工具|手把手|一文读懂|教程合集|你不知道的|免费下载|保姆级教程|top \d+ (?:best |free )?(?:ai|tools|apps)|best ai (?:tools|apps|software) (?:for|of)|sponsored by|register for|webinar|partner content/i
const gadget =
  /(?:内置|搭载|支持|集成|配备|首发).{0,10}AI.{0,26}(?:电视|显示器|耳机|冰箱|手表|键盘|剃须刀|扫地机|洗衣机|空调|手机|相机)|(?:电视|显示器|耳机|冰箱|手表|键盘|扫地机|洗衣机|空调).{0,22}(?:内置|支持|搭载).{0,6}AI|AI赋能|[Aa][Ii] 赋能/i
export function secondaryNoise(s: Story) {
  if (personalized(s) || primary.has(s.source) || isProject(s) || s.source.startsWith('rss-')) return ''
  const title = standard(s.title)
  const material = title + ' ' + standard((s.summary || '').slice(0, 180))
  if (noise.test(title) || gadget.test(title)) return '招聘、营销活动或消费品宣传'
  if (industryEvent.test(title)) return ''
  if (
    /(?:算力|机器人|AI|智驾|智能体).{0,15}(?:风口|大潮|下半场|护城河|新篇章|新浪潮|信任危机|新机遇|新路径|改变未来|资本狂欢)|【(?:钛晨报|早新闻)|大咖谈|早间速递|一周精选|如何.{0,12}(?:逆袭|突围|破局)|会被AI取代|未来已来|遥遥领先|#ad\b/i.test(
      title
    ) &&
    !concreteUpdate.test(title)
  )
    return '泛行业观点或二次汇编'
  if (
    [
      'ithome',
      'tmt',
      'infoq',
      'solidot',
      'aibase',
      'qbit',
      'aihot',
      'mtp',
      'information',
      'tc',
      'verge'
    ].includes(s.source)
  ) {
    if (!aiCore.test(title) && !chip.test(title) && !concreteUpdate.test(material)) return '缺少具体 AI 进展'
    if (
      !concreteUpdate.test(material) &&
      !industryEvent.test(material) &&
      !facts.test(title) &&
      !/\d+(?:\.\d+)?\s*(?:%|亿|万|倍|tokens?|ms)/i.test(material)
    )
      return '缺少可核对的变化'
  }
  return ''
}
function analyze(s: Story) {
  const headline = standard(s.title)
  const lead = standard((s.summary || '').slice(0, 190))
  const ad =
    s.promotion ||
    wireName.test(standard(s.publisher || s.sourceName)) ||
    explicitAd.test(headline + ' ' + lead + ' ' + (s.publisher || s.sourceName))
  if (ad) return { common: '含广告、供稿或促销标记' }
  if (promotion.test(headline) || financial.test(headline))
    return { common: financial.test(headline) ? '证券行情或机构荐股' : '活动招募、榜单或品牌宣传' }
  if (lowFit.test(headline)) return { common: '消费导购或与 AI 行业关联较弱' }
  if (emptyClaims.test(headline) && !facts.test(headline)) return { common: '宣传口号为主，缺少具体进展' }
  const official = primary.has(s.source)
  const secondary = secondaryNoise(s)
  if (secondary) return { strict: secondary }
  const direct = aiCore.test(headline) || (chip.test(headline) && infrastructure.test(headline))
  const specific = direct || aiCore.test(lead)
  const specialty = official || aiFeeds.has(s.source)
  if (!specific && !specialty && !s.source.startsWith('rss-')) return { common: '未发现 AI 行业主题' }
  if (isDigest(s) && !['aitobox', 'hex2077'].includes(s.source))
    return { strict: '多条消息合集，优先保留单篇报道' }
  if (!direct && !specialty && !s.source.startsWith('rss-'))
    return { strict: '标题无明确 AI 主题，仅正文提及' }
  if (
    !specific &&
    !official &&
    !['aihot', 'aitobox', 'hex2077', 'mtp'].includes(s.source) &&
    !s.source.startsWith('rss-')
  )
    return { strict: 'AI 相关性较低' }
  if (
    !official &&
    /惨绝人寰|怀疑人生|杀疯了|卷疯了|全网沸腾|颠覆认知|赚翻了|赢麻了|彻底炸锅|看哭了|离大谱|太离谱|震惊全网|连夜加入.{1,20}粉丝团/.test(
      headline
    )
  )
    return { strict: '标题夸张，优先保留事实报道' }
  if (
    !official &&
    !facts.test(headline) &&
    !/发文|报告|人类控制|融资|前沿|研究|公布|实验|数据集|论文/.test(headline) &&
    /[:：]?为什么|怎么办[?？]|怀疑人生|你猜|谁能想到|别错过|到底有多|惨绝人寰|万万没想到|颠覆认知|杀疯了|震惊|赚翻|看哭|全网沸腾|卷疯了|吓人|时代[，、]?如何|正在重塑|的三场硬仗|你防得住吗|重新定义|不再焦虑|[?？]$/.test(
      headline
    )
  )
    return { strict: '观点或标题吸引点击，缺少可核对的进展' }
  return {}
}
const cache = new WeakMap<Story, ReturnType<typeof analyze>>()
export function filterReason(s: Story, p: Preferences): string {
  if (personalized(s) || isProject(s)) return ''
  if (p.mutedPublishers?.length) {
    const names = [s.publisher, s.sourceName].filter(Boolean).map((n) => standard(n!))
    if (p.mutedPublishers.some((name) => names.includes(standard(name)))) return '已屏蔽发布方'
  }
  if (p.newsFilter === 'all') return ''
  let signals = cache.get(s)
  if (!signals) {
    signals = analyze(s)
    cache.set(s, signals)
  }
  return signals.common || (p.newsFilter === 'balanced' ? '' : signals.strict) || ''
}

export function canAlert(s: Story, p: Preferences) {
  if (commercial(s) || isDigest(s) || filterReason(s, p)) return false
  if (personalized(s)) return true
  if (explicitAd.test(s.title + ' ' + s.summary) || financial.test(s.title) || lowFit.test(s.title))
    return false
  if (
    /爆料|传闻|网传|据传|或将|有望|疑似|传言|尚未确认|或将推出|rumou?r|reportedly|might|alleged|how to |指南|教程|盘点|专访|实测|对比|报名|直播预告/i.test(
      s.title
    )
  )
    return false
  // A casual reference inside the description must not bypass the user's score threshold.
  if (
    s.score < p.threshold &&
    p.watches.length &&
    (!p.watches.some((w) => standard(s.title + ' ' + (s.translated || '')).includes(standard(w))) ||
      (!primary.has(s.source) && !isProject(s) && !facts.test(s.title)))
  )
    return false
  return true
}

const bonuses = new WeakMap<Story, Pick<Story, 'title' | 'source'> & { bonus: number }>()
export function relevanceBonus(s: Story) {
  const { title, source } = s
  const last = bonuses.get(s)
  if (last && last.title === title && last.source === source) return last.bonus
  const bonus = headlineBonus(s)
  bonuses.set(s, { title, source, bonus })
  return bonus
}
function headlineBonus(s: Story) {
  if (isDigest(s)) return -19
  if (personalized(s)) return 8
  if (s.source.startsWith('gh-')) return -8
  if (s.source === 'github-picks') return 5
  const direct = aiCore.test(s.title)
  return (
    (primary.has(s.source) ? 9 : 0) +
    (direct ? 5 : 0) +
    (facts.test(s.title) ? 4 : 0) -
    (/传闻|据传|疑似|消息称|或将|曝光|rumou?r|reportedly/.test(s.title) ? 15 : 0)
  )
}
