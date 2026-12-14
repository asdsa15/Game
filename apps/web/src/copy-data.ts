/**
 * C 线文案包（copy_pack.json · version 1）的前端镜像。
 * 本文件由 `node scripts/gen-copy.mjs` 从文案交付生成，**请勿手改**；
 * 改文案请回到 C 线交付目录，再重跑生成器。
 * 运行时只取 text/next/target/variants；note 是评审追溯，不上屏也不入包。
 */

export interface CopyVariant {
  scene?: string;
  text: string;
  next?: string;
  target?: string;
  inPanel?: boolean;
}

export interface CopyEntry {
  scene: string;
  text: string;
  next?: string;
  target?: string;
  variants?: Record<string, CopyVariant>;
}

export const COPY_VERSION = 1;

export const COPY_SOURCE = 'docs/04_叙事与文本/文案交付_20261207/copy_pack.json';

export const COPY_ENTRIES: Readonly<Record<string, CopyEntry>> = {
  'empty.beastyard': {
    scene: '兽苑空态：尚无灵兽',
    text: '兽苑虚寂，未收一兽。灵兽可助战、炼化、守福地，道途不孤。',
    next: '前往秘境',
    target: 'play/trial/dungeon',
  },
  'empty.xingnang': {
    scene: '行囊全空',
    text: '行囊萧然，丹药材料皆无。可往坊市置办，或开炉自炼。',
    next: '前往坊市',
    target: 'play/craft/craft',
  },
  'empty.fangshi': {
    scene: '坊市出售列表为空：行囊无可售之物',
    text: '行囊无余物，坊市便无可售。且往秘境寻获，再论低买高卖。',
    next: '前往秘境',
    target: 'play/trial/dungeon',
  },
  'empty.daozang': {
    scene: '道藏·道痕未积，未立主修',
    text: '道藏未启，道痕尚浅。读经、论道、潜心行事，皆可积痕；痕深方可立主修。',
    next: '前往行事',
    target: 'play/trial/actions',
  },
  'empty.renshi': {
    scene: '人事空：尚无往来故人',
    text: '故人未至，门庭冷落。走访问道、行善论交，日久自成脉络。',
    next: '前往行事',
    target: 'play/trial/actions',
  },
  'empty.jishi': {
    scene: '纪事空：此世尚未落笔',
    text: '此世尚未落笔。一行一事，行过便记，岁月自成卷帙。',
    next: '开始行事',
    target: 'play/trial/actions',
  },
  'empty.zhangmu': {
    scene: '账目空：尚无灵石往来',
    text: '账上清白，尚无往来。行事历练、物货聚散，皆录于此。',
    next: '开始行事',
    target: 'play/trial/actions',
  },
  'empty.fudi': {
    scene: '福地空态·未解锁（境界未至）',
    text: '境界未至，福地未启。先稳道基，待仙窍自开。',
    next: '前往修行',
    target: 'play/trial/actions',
    variants: {
      unlocked_empty: {
        scene: '福地已辟，设施与灵植皆无',
        text: '福地已辟，设施未立。栽种灵植、营造设施，底蕴方可渐积。',
        next: '营造设施',
        target: 'play/base/cave',
        inPanel: true,
      },
    },
  },
  'empty.tuteng': {
    scene: '图腾（道脉意象图鉴）无收录',
    text: '图腾未显，道脉难名。阅历既深、道痕既积，古图自现。',
    next: '前往行事',
    target: 'play/trial/actions',
  },
  'empty.gongming': {
    scene: '共鸣图鉴空：尚无成套收录',
    text: '图鉴未集，共鸣未生。同组之物收齐，方得成套之益。',
    next: '前往秘境',
    target: 'play/trial/dungeon',
  },
  'empty.lianzhao': {
    scene: '连招谱空：尚无连招',
    text: '连招未谱，前后招未接。修习术法、磨砺招式，杀式自开。',
    next: '配置连招',
    target: 'play/craft/craft',
  },
  'empty.yiji': {
    scene: '遗迹无线索或未发现',
    text: '遗迹隐于山川，尚无线索。游历打听、循迹寻踪，方得其门。',
    next: '前往行事',
    target: 'play/trial/actions',
  },
  'micro.xinggong': {
    scene: '行功结算',
    text: '一周天毕，修为微长。',
  },
  'micro.xinggong_full': {
    scene: '修为已满，提示破境',
    text: '修为已满，可择机破境。',
  },
  'micro.biguan_start': {
    scene: '开始闭关',
    text: '封门闭关，外事不闻。',
  },
  'micro.biguan_end': {
    scene: '闭关结束，点出代价',
    text: '闭关既毕，进境虽速，气血有亏。',
  },
  'micro.breakthrough_ok': {
    scene: '破境成功',
    text: '天关既破，境界一新。',
  },
  'micro.breakthrough_fail': {
    scene: '破境失败',
    text: '破关未成，道基微损。',
  },
  'micro.tribulation_ok': {
    scene: '渡劫成功',
    text: '雷劫散尽，道基愈固。',
  },
  'micro.buy_ok': {
    scene: '购入成功',
    text: '购入{name}，{price}石。',
  },
  'micro.stones_short': {
    scene: '灵石不足，购入/升级失败',
    text: '灵石不足，交易未成。',
  },
  'micro.sell_ok': {
    scene: '卖出成功',
    text: '已售{name}，{price}石。',
  },
  'micro.gather_ok': {
    scene: '采集/狩猎有所获',
    text: '入山寻采，携归满篓。',
  },
  'micro.gather_empty': {
    scene: '采集空手或遇险',
    text: '山灵未许，此行空归。',
  },
  'micro.craft_ok': {
    scene: '炼丹制符成功',
    text: '一炉功成，火候恰好。',
  },
  'micro.craft_fail': {
    scene: '炸炉/炼制失败',
    text: '炉火一散，此炉未成。',
  },
  'micro.feed_ok': {
    scene: '喂养灵兽',
    text: '灵兽得食，驯意渐生。',
  },
  'micro.feed_none': {
    scene: '缺粮，无法喂养',
    text: '食粮已尽，无从喂养。',
  },
  'micro.starve': {
    scene: '灵兽饥饿警告',
    text: '灵兽久饥，战力减半。',
  },
  'micro.refine_ok': {
    scene: '炼化灵虫/材料',
    text: '炼化已成，化为资材。',
  },
  'micro.bid_ok': {
    scene: '拍卖出价',
    text: '出价已落，且待终场。',
  },
  'micro.bid_win': {
    scene: '竞拍成功',
    text: '一槌定音，此物归汝。',
  },
  'micro.bid_lose': {
    scene: '出价被超/未竞得',
    text: '他人价高，此物无缘。',
  },
  'micro.combat_win': {
    scene: '战斗胜利',
    text: '敌锋已挫，清点斩获。',
  },
  'micro.combat_lose': {
    scene: '战斗失败/撤退',
    text: '力竭而退，且整残局。',
  },
  'micro.gift_ok': {
    scene: '送礼/探望提升好感',
    text: '礼物已达，情意微增。',
  },
  'micro.cooldown': {
    scene: '冷却未过',
    text: '时候未到，且自守候。',
  },
  'micro.save_ok': {
    scene: '本机存档成功',
    text: '此卷已存，本机可续。',
  },
  'micro.save_fail': {
    scene: '本机存档失败，给重试',
    text: '落墨未成，请重试一次。',
  },
  'micro.syncing': {
    scene: '云端同步中',
    text: '正在合卷。',
  },
  'micro.sync_fail': {
    scene: '同步失败，本机进度保留',
    text: '合卷未成，进度存于本机，可重试。',
  },
  'micro.offline': {
    scene: '离线提示',
    text: '离线亦可修行，联网自合。',
  },
  'micro.import_bad': {
    scene: '文本码无效',
    text: '文码残缺，未能展开。',
  },
  'micro.equip_ok': {
    scene: '装配术法',
    text: '已装配，术法随身。',
  },
  'btn.start': {
    scene: '首页无存档主按钮',
    text: '开始一世',
  },
  'btn.continue': {
    scene: '首页有存档主按钮',
    text: '续此前缘',
  },
  'btn.enter': {
    scene: '创角提交主按钮',
    text: '踏入仙途',
  },
  'btn.act': {
    scene: '行事页主行动',
    text: '行功',
  },
  'btn.seclude': {
    scene: '行事页次级操作',
    text: '闭关',
  },
  'btn.breakthrough': {
    scene: '可破境时主按钮',
    text: '破境',
  },
  'btn.prepare_trib': {
    scene: '天劫垂象时按钮',
    text: '备劫',
  },
  'btn.go_dungeon': {
    scene: '空态/目标条前往秘境',
    text: '前往秘境',
  },
  'btn.go_actions': {
    scene: '空态前往行事',
    text: '前往行事',
  },
  'btn.feed': {
    scene: '灵虫喂养',
    text: '喂养',
  },
  'btn.sortie': {
    scene: '灵虫出战',
    text: '出战',
  },
  'btn.refine': {
    scene: '灵虫/材料炼化',
    text: '炼化',
  },
  'btn.unequip': {
    scene: '卸下装备/术法/称号',
    text: '卸下',
  },
  'btn.buy': {
    scene: '坊市购入',
    text: '购入',
  },
  'btn.sell': {
    scene: '坊市出售',
    text: '出售',
  },
  'btn.bid': {
    scene: '拍卖出价',
    text: '出价',
  },
  'btn.save': {
    scene: '本机存档',
    text: '存档',
  },
  'btn.cloud_read': {
    scene: '读取云端存档',
    text: '读取云端',
  },
  'btn.export_code': {
    scene: '导出存档文本码',
    text: '导出文本码',
  },
  'btn.import_code': {
    scene: '导入存档文本码',
    text: '导入文本码',
  },
  'btn.restart': {
    scene: '重开此世',
    text: '重开此世',
  },
  'btn.confirm': {
    scene: '通用确认',
    text: '确认',
  },
  'btn.skip_guide': {
    scene: '跳过新手引导',
    text: '略过引导',
  },
  'chron.gain': {
    scene: '纪事语义标签：获得',
    text: '获得',
  },
  'chron.loss': {
    scene: '纪事语义标签：损失',
    text: '损失',
  },
  'chron.breakthrough': {
    scene: '纪事语义标签：突破',
    text: '突破',
  },
  'chron.danger': {
    scene: '纪事语义标签：危险',
    text: '危险',
  },
  'chron.fortune': {
    scene: '纪事语义标签：机缘',
    text: '机缘',
  },
  'chron.relations': {
    scene: '纪事语义标签：人事',
    text: '人事',
  },
  'ending.sit': {
    scene: '结局·坐化（清寂）',
    text: '霜降之夕，洞府唯一灯如豆。汝照常扫阶，竹帚过处，露水于青石上作短短一线，转瞬即干。小徒抱衾而入，言山下已落两番雪，问可封门。汝命留北窗，曰：「风入，室得不闷。」\n\n徒为展平蒲团，复问明日晨课读何卷。汝指案头《常清经》，话到唇边，乃易曰：「先烧水。」徒蹲炉前拨炭，火光映其半面。汝听水响，忽觉此声稳于钟磬。\n\n夜阑，徒睡廊下，手犹握帚。汝以衣覆之，轻抽门闩。归座，不结印，但以掌心贴膝。风自窗隙入，掀动经卷，止于有字之页。\n\n灯芯渐短，汝数檐滴，一滴，两滴。至第七滴，胸中浊气徐徐而散。汝不挽，亦不唤。竹帚斜倚门边，所扫之处干干净净；明朝日光，自当照入。\n\n竹影移阶夜渐阑\n灯花落尽火犹残\n明朝童子开门入\n只讶蒲团上月寒',
  },
  'ending.fall': {
    scene: '结局·陨落（壮烈）',
    text: '断桥之东，追兵火把连成一线。汝退至桥心，以最后三张金符拍入栏楯，顾谓押后师弟曰：「率众走，桥不必守。」师弟问汝奈何。汝踏住其递来之绳，笑曰：「吾自幼怕水。」\n\n桥下黑水卷着碎冰。首敌跃登，剑犹未稳，汝剑已掠其锁骨；次者以盾撞来，汝侧身让过，反手削断其膝弯。金符一张张亮起，复将扑近之五六人逼退半丈。\n\n师弟不肯去。汝厉声叱之，抬剑横斩，剑气断其退路，亦斩落桥头石栏。碎片落水，追兵一时不敢上前。汝插剑桥缝，双手结印，指节因用力而发白。\n\n有人呼汝之名，声隔雨而颤。汝不答，惟将剑锋再压低一寸。金符连成一道耀目光幕，桥身在光中缓缓下沉。最后一眼，见师弟抱着伤卒跃上岸，汝乃闭目。\n\n雨压危桥剑影寒\n孤身横剑立江干\n令出寒江万山寂\n血染征袍犹未乾',
  },
  'ending.ascend': {
    scene: '结局·登仙（壮丽）',
    text: '最后一段天路断在云上，左右皆是无底星渊。汝将四枚古境残片嵌入随身铜灯，灯焰立起，照出对面一线苍白山脊。风自渊底吹来，吹得衣袍鼓紧，汝闻己骨作响。\n\n第一块残片化为石梁，第二块化为锁链；第三块没入云中，唤来一场倒流之雨，水珠向天而起，替汝冲去碑上尘。最后一块握于掌心，渐与血肉相融，痛得汝几松不开指。\n\n下方有钟声，一下，两下，乃山门报时。汝不回头，只将铜灯举高。灯光穿过星渊，在对岸搭成一座薄如纸之桥。桥身仅容一人通过，踏上去竟无半点声响。\n\n仰视天门，并非金阙玉阶，只是黑暗中一道正在合拢之缝。缝后无仙乐，唯有无数星光向外流动。汝加快脚步，解下外衣留在桥头。衣袍随风一卷，宛如一盏终于熄灭的灯。\n\n四境云断补苍茫\n手把残虹作渡梁\n一步不教尘土落\n天河倒影满衣裳',
  },
  'ending.modao': {
    scene: '结局·魔道至尊（苍凉）',
    text: '登顶那夜，山上落着黑雪。汝穿过三千级石阶，两旁人影皆跪，无人抬头。殿门以兽骨为环，推开时发出沉闷一响。宝座上铺着新鲜虎皮，足边摆一只旧碗，碗中空空。\n\n左右奉上冠冕，请至尊吩咐。汝取下冠，放在碗旁，问：「东边的水引通了么？」众人面面相觑，无人敢答。汝走到殿外，看山下灯火，果然只亮着半座城，另一半浸在洪水里。\n\n汝抬手，命亲信开仓，又命术士筑坝。二人领命退下，衣摆扫过门槛。殿内重归安静。有人低声提醒，那些百姓昨日还骂过汝。汝曰：「去。」其人不敢再言，躬身退入暗处。\n\n夜半，呼声自山脚传来，一声高过一声，皆称至尊。汝独坐宝座，听那声音被宫墙切成碎片。旧碗里不知何时落进一片雪，汝伸手挡住檐上漏下的风，护住那一点白。\n\n白骨为阶黑水寒\n千灯照影上雕栏\n殿中呼声高似海\n一尊独对夜灯残',
  },
  'flavor.sp_01_green_wood': {
    scene: '灵虫文案建议·青木雀',
    text: '衔青籽一粒，能苏枯枝；鸣声清越，每随采药人后觅取新芽。',
  },
  'flavor.sp_10_snow_rabbit': {
    scene: '灵虫文案建议·星雪兔',
    text: '奔则足下星屑暗生，踏雪无痕；嗜食带露新草。',
  },
  'flavor.sp_15_green_parrot': {
    scene: '灵虫文案建议·银翠鹦鹉',
    text: '翠羽银喙，效人言唯能短句；每以主人叮嘱，复述于来客。',
  },
  'flavor.sp_16_blue_otter': {
    scene: '灵虫文案建议·绯蓝獭',
    text: '蓝毛泛绯，立急流而身不动；捕鱼前，先以爪试水寒暖。',
  },
  'flavor.sp_30_blue_butterfly': {
    scene: '灵虫文案建议·星蓝蝶',
    text: '蓝翼洒尘如星，所止之花先开；性怯风，亦恶喧阗。',
  },
  'flavor.sp_32_white_weasel': {
    scene: '灵虫文案建议·白白鼬',
    text: '白裘轻软，身法灵巧；丹果滚落，能一一接取，爪不留痕。',
  },
  'flavor.sp_35_jade_monkey': {
    scene: '灵虫文案建议·银玉猴',
    text: '玉肢银尾，便捷善猱；喜效炼器之术，得之速，忘之亦速。',
  },
  'flavor.sp_36_black_crow': {
    scene: '灵虫文案建议·绯墨鸦',
    text: '墨羽映绯，能记曲折山路；唯好藏灵石，往往忘其处。',
  },
  'flavor.sp_46_white_monkey': {
    scene: '灵兽文案建议·绯白猴',
    text: '白毛绯面，手足巧捷；能为同侪葺理巢居，亦时窃藏丹果一枚。',
  },
  'flavor.sp_55_copper_dog': {
    scene: '灵虫文案建议·银铜犬',
    text: '铜爪银耳，性忠而敏；能循主人余气，自觅归途。',
  },
  'btn.pool_confirm': {
    scene: '投胎帖选中确认',
    text: '选此命',
  },
  'btn.reroll': {
    scene: '投胎帖重掷按钮',
    text: '再掷一命',
  },
  'btn.reroll_charm': {
    scene: '以逆命符追加重掷',
    text: '焚符再掷',
  },
  'micro.reroll_ok': {
    scene: '重掷成功',
    text: '三帖俱换，命入新局。',
  },
  'micro.reroll_none': {
    scene: '重掷次数已尽',
    text: '命数已定，再掷无门。',
  },
  'btn.grant_entry': {
    scene: '创角页授权入口，仅授权态渲染',
    text: '天官赐福',
  },
  'btn.grant_verify': {
    scene: '兑换码提交按钮',
    text: '验符',
  },
  'btn.grant_close': {
    scene: '授权面板收起',
    text: '收起',
  },
  'micro.grant_ok': {
    scene: '核销成功',
    text: '符验既真，天官有谕。',
  },
  'micro.grant_used': {
    scene: '此码已核销',
    text: '此符早有人验过。',
  },
  'micro.grant_denied': {
    scene: '本机无管理员授权',
    text: '未奉天官之命，指定无效。',
  },
  'micro.code_expired': {
    scene: '兑换码过期',
    text: '符上朱印已褪，过期不验。',
  },
  'micro.code_used': {
    scene: '兑换码已核销',
    text: '此符早有人验过。',
  },
  'micro.code_fake': {
    scene: '签名校验失败',
    text: '符文不真，拒而不受。',
  },
  'micro.code_scope': {
    scene: '越权 grant，池外项',
    text: '符谕所赐，越了名籍。',
  },
  'micro.code_offline': {
    scene: '服务端不可达',
    text: '天听未达，且候片刻。',
  },
  'btn.break_foundation': {
    scene: '三关第一关按钮',
    text: '立基',
  },
  'btn.break_tribulation': {
    scene: '三关第二关按钮',
    text: '渡劫',
  },
  'btn.break_settle': {
    scene: '三关第三关按钮',
    text: '定境',
  },
  'btn.break_resist': {
    scene: '渡劫硬抗',
    text: '硬抗',
  },
  'btn.break_borrow': {
    scene: '渡劫借力',
    text: '借力',
  },
  'btn.break_trick': {
    scene: '渡劫取巧',
    text: '取巧',
  },
  'btn.break_steady': {
    scene: '道果择稳',
    text: '择稳',
  },
  'btn.break_risky': {
    scene: '道果择险',
    text: '择险',
  },
  'btn.break_gamble': {
    scene: '道果择博',
    text: '择博',
  },
  'micro.break_scar': {
    scene: '道伤加深',
    text: '道伤又深一层。',
  },
  'btn.bmpath': {
    scene: '本命择器路',
    text: '择器路',
  },
  'btn.bmtemper': {
    scene: '本命淬炼',
    text: '淬炼',
  },
  'btn.bmdomain': {
    scene: '本命开器域',
    text: '开器域',
  },
  'btn.bmtrial': {
    scene: '本命渡器劫',
    text: '渡器劫',
  },
  'btn.sect_build': {
    scene: '宗门建筑兴工',
    text: '兴工',
  },
  'btn.sect_assign': {
    scene: '宗门弟子派差',
    text: '派差',
  },
  'btn.clan_project': {
    scene: '家族立项',
    text: '立项',
  },
  'btn.clan_council': {
    scene: '家族召族议',
    text: '召族议',
  },
  'btn.beast_explore': {
    scene: '灵兽历练',
    text: '历练',
  },
  'btn.beast_groom': {
    scene: '灵兽亲近',
    text: '相守',
  },
  'btn.beastevo': {
    scene: '灵兽促变',
    text: '促变',
  },
  'empty.sect': {
    scene: '宗门空态：未入宗门',
    text: '山门未进，名籍未挂。且修自艺，或投名帖自荐。',
    next: '前往行事',
    target: 'play/trial/actions',
  },
  'empty.clan': {
    scene: '家族空态：未立家族',
    text: '宗族未立，谱牒未开。积业置产，方可聚族而居。',
    next: '前往行事',
    target: 'play/trial/actions',
  },
  'empty.beast': {
    scene: '灵兽苑空态：未收灵兽',
    text: '兽苑虚寂，未收一兽。灵兽可出战、历练、守山门。',
    next: '前往秘境',
    target: 'play/trial/dungeon',
  },
  'empty.shinto': {
    scene: '神道空态：未启',
    text: '香火未沾，神道未启。立庙收众，方有香火可食。',
    next: '前往行事',
    target: 'play/trial/actions',
  },
  'empty.shenrealm': {
    scene: '神域空态：未启',
    text: '未至通天，难登神域。柱位既高，天门自开。',
    next: '去修炼',
    target: 'play/trial/actions',
  },
  'btn.shen_reside': {
    scene: '神祠驻锡',
    text: '驻锡一庙',
  },
  'btn.shen_ritual': {
    scene: '主持科仪',
    text: '主持科仪',
  },
  'btn.shen_manifest': {
    scene: '显圣',
    text: '显圣',
  },
  'btn.shen_vow': {
    scene: '应愿入口',
    text: '应愿',
  },
  'btn.shen_ascend': {
    scene: '登天入神域',
    text: '登天',
  },
  'btn.shen_descend': {
    scene: '下界归庙',
    text: '下界',
  },
  'btn.vow_ying': {
    scene: '应愿三选：应',
    text: '应下此愿',
  },
  'btn.vow_ju': {
    scene: '应愿三选：拒',
    text: '婉言谢却',
  },
  'btn.vow_zhi': {
    scene: '应愿三选：制',
    text: '以愿制愿',
  },
  'micro.incense_short': {
    scene: '香火不足',
    text: '香火不足，显圣不成。',
  },
  'micro.vow_overdue': {
    scene: '愿债逾期',
    text: '愿债逾期，怨念暗生。',
  },
  'micro.resent_up': {
    scene: '怨念上升',
    text: '怨念渐浓，香客渐少。',
  },
  'micro.manifest_ok': {
    scene: '显圣成功',
    text: '显圣一次，香客相传。',
  },
  'micro.pillar_down': {
    scene: '柱位跌落',
    text: '柱位动摇，跌落一柱。',
  },
  'micro.shenwei_up': {
    scene: '神威提升',
    text: '神威加身，庙制升档。',
  },
  'micro.exam_pass': {
    scene: '考功通过',
    text: '考功得过，神位坐稳。',
  },
  'micro.arrest_come': {
    scene: '祀部缉拿',
    text: '祀部缉拿，已至门前。',
  },
};
