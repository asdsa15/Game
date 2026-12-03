/* 问道长生 · Service Worker
 * 缓存版本与预缓存清单由 vite.config.ts 在构建时注入。
 * 静态产物缓存优先；页面导航网络优先；API 与开发资源不接管。
 */
const CACHE_NAME = 'wendao-web-8a7157c571f0';
const PRECACHE_ASSETS = ["./","./index.html","./build-info.json","./manifest.webmanifest","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./icons/apple-touch-icon.png","./icons/favicon-32.png","./assets/index-Bs2G8ZPi.js","./assets/vendor-BIvpDGIW.js","./assets/index-Dd2Q9JX1.css"];
const RUNTIME_ASSETS = ["./assets/AdminView-DkiIP_AU.css","./assets/AdminView-K5MF2jrZ.js","./assets/AdvancedPanels-CbLW_FPJ.js","./assets/AdvancedPanels-DmEOm6A0.css","./assets/AuctionPanel-B0Ld71sh.css","./assets/AuctionPanel-xE4gor9P.js","./assets/AuthView-ZUGfg2uS.js","./assets/AuthView-iqjCSgqp.css","./assets/BuildPanel-BHIH2nj3.js","./assets/BuildPanel-BIUEeaHv.css","./assets/CombatView-B1qRC_U5.css","./assets/CombatView-CgsiM2WE.js","./assets/CompanionPanel-BE0uz20D.css","./assets/CompanionPanel-b1sTaA75.js","./assets/DungeonPanel-BM3d-VMH.css","./assets/DungeonPanel-Di-hG1pE.js","./assets/GamePanels-BekN9I07.css","./assets/GamePanels-Dy1fj339.js","./assets/HomeView-DkPl8aGk.css","./assets/HomeView-z5BTRk7a.js","./assets/PlanBPanel-6g6V_r1w.css","./assets/PlanBPanel-DKFeym4i.js","./assets/PlayView-DSDPgkyX.js","./assets/PlayView-HuIGX8n3.css","./assets/RelationsPanel-C9Ci3nXc.css","./assets/RelationsPanel-D8TbLKhd.js","./assets/RuinPanel-C93c0MGu.css","./assets/RuinPanel-CuJ4qlxy.js","./assets/SaveCodePanel-BcK0xHA6.css","./assets/SaveCodePanel-DzQvK2p-.js","./assets/SceneImage-C0p4c77k.css","./assets/SceneImage-CBWl-bsj.js","./assets/TimedPanel-BnqnoXWc.js","./assets/TimedPanel-DcisuxHv.css","./assets/ach_ach_identity-DRGXVLft.jpg","./assets/ach_ach_longevity-BJd9acFp.jpg","./assets/ach_ach_mystery-C8-zBzEM.jpg","./assets/ach_ach_survival-o1O5TvIu.jpg","./assets/ach_craft_dan-BqRHpDfW.jpg","./assets/ach_craft_fourarts-DQynuW--.jpg","./assets/ach_craft_trade-CEpiSiaT.jpg","./assets/ach_dao_ascend-CqkjTOKH.jpg","./assets/ach_dao_authority-sEZHhUuZ.jpg","./assets/ach_dao_realm-WnFpTDLG.jpg","./assets/ach_guo_fall-Dm39WnsJ.jpg","./assets/ach_guo_karma-CWAov9GP.jpg","./assets/ach_mi_treasure-BHXCHJga.jpg","./assets/ach_mi_wander-Bcvqvo1K.jpg","./assets/ach_ren_bond-ClGcalxW.jpg","./assets/ach_ren_rift-CaNoWwF-.jpg","./assets/ach_shen_pillars-BG-IAMZo.jpg","./assets/ach_shen_worship-O141Q1la.jpg","./assets/ach_shi_fame-BKBcwYTm.jpg","./assets/ach_shi_found-Bs2EhykA.jpg","./assets/ach_shi_join-BSUFSuI5.jpg","./assets/ach_war_conquest-DlUsrhwC.jpg","./assets/ach_war_survival-CPJS4j38.jpg","./assets/amb_enc_common-BBFX7oXA.jpg","./assets/amb_enc_shen-B2nV48NI.jpg","./assets/amb_enc_xian-C0YL7pOn.jpg","./assets/amb_ev_good-BkDHOrXb.jpg","./assets/amb_ev_risk-BdII9kVJ.jpg","./assets/array_zhenJuLing-CQIsjVz8.jpg","./assets/array_zhenMiZong-b5fnnTxL.jpg","./assets/array_zhenSuoLing-CVV_uIHM.jpg","./assets/array_zhenWuXing-Cz-IPml2.jpg","./assets/art-batch9-vylNiOKh.js","./assets/art-brand-BJtnSCS7.js","./assets/art-icons-BwfXT9Rj.js","./assets/art-plan-b-DMZhLsQ6.js","./assets/art-scenes-CEX1Zqd5.js","./assets/art-ui-banner-DcYCIA4X.js","./assets/art-ui-empty-Dpo0qUat.js","./assets/art-ui-fx-B2OjbS4_.js","./assets/artifact_jiuzhuan-Bbd2UU0x.jpg","./assets/artifact_taiyin-DFHM3bY7.jpg","./assets/artifact_wanling-DNfc_ZdD.jpg","./assets/ava_nan_daotai-B_s5qbjE.jpg","./assets/ava_nan_jindan-C_mYawqm.jpg","./assets/ava_nan_lianqi-mmTVyAoG.jpg","./assets/ava_nan_taixi-BOUGZP30.jpg","./assets/ava_nan_zhuji-C_7UsEIo.jpg","./assets/ava_nan_zifu-BmyYHMQt.jpg","./assets/ava_nv_daotai-Di20Xgrc.jpg","./assets/ava_nv_jindan-B9DVv4v5.jpg","./assets/ava_nv_lianqi-GPLUkokC.jpg","./assets/ava_nv_taixi-D3gFPtHQ.jpg","./assets/ava_nv_zhuji-vnFlXNoN.jpg","./assets/ava_nv_zifu-BiQAc8SO.jpg","./assets/bdg_title_age_120-BWkIbrvo.jpg","./assets/bdg_title_craft_dan-DUeElFdO.jpg","./assets/bdg_title_craft_zhen-DNXXE2gt.jpg","./assets/bdg_title_ending_ascend-D-FFAcW7.jpg","./assets/bdg_title_ending_zhenjun-BGJ9DEmi.jpg","./assets/bdg_title_fame_1000-Dl9NDL4Q.jpg","./assets/bdg_title_fame_3000-C89tKOJr.jpg","./assets/bdg_title_fate_awaken-D2QH2_1z.jpg","./assets/bdg_title_fate_master-BGchRyeK.jpg","./assets/bdg_title_four_seals-_4gSpjjM.jpg","./assets/bdg_title_kill_100-Dmo9IbzU.jpg","./assets/bdg_title_realm_daotai-CsN0JFYt.jpg","./assets/bdg_title_zhuji-Dm5oUmyQ.jpg","./assets/body_chaos-_tTQ5OMC.jpg","./assets/body_chun-D-Qw5t1-.jpg","./assets/body_dao-xIWwolpn.jpg","./assets/body_ice-CLQhj1Rk.jpg","./assets/body_nine-tkhrQhfy.jpg","./assets/body_plain-BAXn7dY2.jpg","./assets/body_sword-DdrZUPRb.jpg","./assets/body_xuan-D_f4437W.jpg","./assets/break_0-UVlDO40-.jpg","./assets/break_1-1ncozmJZ.jpg","./assets/break_2-D83po_0q.jpg","./assets/break_3-CdbbXbaT.jpg","./assets/break_4-CnhkUvoo.jpg","./assets/break_5-dR7VET2V.jpg","./assets/cave-IA8y8YjY.jpg","./assets/cave_danyao-BxsNtbm0.jpg","./assets/cave_foundation_vortex-Bg4bx3eo.jpg","./assets/cave_grade_exalted-C0DSvlcX.jpg","./assets/cave_grade_lower-DUIzn1OC.jpg","./assets/cave_grade_special-zjsQDBkV.jpg","./assets/cave_grade_upper-Db9NS89N.jpg","./assets/cave_julingtian-D_y92bCH.jpg","./assets/cave_lingquan-rbrqWo0x.jpg","./assets/cave_map_base-BIM1NNbG.jpg","./assets/cave_xingxiang-zGtQ6Cgs.jpg","./assets/cave_zhenfa-Cej2oY9S.jpg","./assets/cinnabar-Mv034ma6.webp","./assets/combo_fenshan-GH6KQkj8.jpg","./assets/combo_fuer-CURxzYq5.jpg","./assets/combo_hantan-Drmt2-cW.jpg","./assets/combo_leiluo-Clm53Y3L.jpg","./assets/combo_liuzhuan-DKzhhecQ.jpg","./assets/combo_luojing-CX9VpLUd.jpg","./assets/combo_xuewei-Dsz3ZKTa.jpg","./assets/combo_zhenya-PDu21qy1.jpg","./assets/craft_dan-BEc1Ni_b.jpg","./assets/craft_fu-CBz2TXMX.jpg","./assets/craft_qi-BcTuCjEa.jpg","./assets/craft_zhen-CzaCePEy.jpg","./assets/di_chen-BXbTVCTc.jpg","./assets/di_chou-DONyrZqf.jpg","./assets/di_hai-DNUKGX33.jpg","./assets/di_mao-CyAz_YOW.jpg","./assets/di_shen-Bj3vjc9H.jpg","./assets/di_si-DurrD9vE.jpg","./assets/di_wei-B0fT3vKc.jpg","./assets/di_wu-Df5wIWDG.jpg","./assets/di_xu-JwIvbSyI.jpg","./assets/di_yin-BGlaPguo.jpg","./assets/di_you-RgglXoiR.jpg","./assets/di_zi-DSLsSUXS.jpg","./assets/dongtian-DQ89gcu6.jpg","./assets/dying-CCAVdPc9.jpg","./assets/el_earth-xN_77EV2.jpg","./assets/el_fire-C5eGKtdf.jpg","./assets/el_ice-B4Hf8eia.jpg","./assets/el_metal-fi-UH0EB.jpg","./assets/el_thunder-DxrPVgC-.jpg","./assets/el_water-B1D0SWo2.jpg","./assets/el_wind-BbCRpBm7.jpg","./assets/el_wood-3GrKUEtf.jpg","./assets/end_ascend-BqeUwb2i.jpg","./assets/end_daohua-CS90OEoo.jpg","./assets/end_daotai-D9mdm7Sh.jpg","./assets/end_fall-CDLQ2NMz.jpg","./assets/end_guowei-CDdKkWBL.jpg","./assets/end_modao-7Y12A5GG.jpg","./assets/end_reinc-RKjU0dyE.jpg","./assets/end_shizun-BU26KFGf.jpg","./assets/end_sit-0JiH03_9.jpg","./assets/end_xianzun-ZjIEZqym.jpg","./assets/end_xiaoyao-DNxJMByo.jpg","./assets/end_zhenjun-BJ167Quk.jpg","./assets/fn_atk-D5fnHjm2.jpg","./assets/fn_blood-C_uRe5Ri.jpg","./assets/fn_buff-DSI22Wk6.jpg","./assets/fn_control-xfXZgEmz.jpg","./assets/fn_def-BQrDaHPl.jpg","./assets/fn_escape-3fFcLIpw.jpg","./assets/fn_poison-N0gLQgjp.jpg","./assets/fn_talisman-CfW56Eu3.jpg","./assets/foundation_foundation_01-DmdercUW.jpg","./assets/foundation_foundation_02-DtULrh0M.jpg","./assets/foundation_foundation_03-C7fSQzob.jpg","./assets/foundation_foundation_04-C-GOVQ6u.jpg","./assets/foundation_foundation_05-DVbeMOQN.jpg","./assets/foundation_foundation_06-d9S7aDbp.jpg","./assets/foundation_foundation_07-uPsJewmo.jpg","./assets/foundation_foundation_08-DTZ4hOSj.jpg","./assets/front_character_demon_emperor-FSufj3nx.webp","./assets/front_character_demon_general-CcBhXE-v.webp","./assets/front_character_demon_lord-qPjhxKvq.webp","./assets/front_character_herb_spirit-CDEf6hAU.webp","./assets/front_character_medicine_immortal-ClxtHsv8.webp","./assets/front_character_nine_infant-Ga94_fge.webp","./assets/front_character_protagonist-B2NxynP-.webp","./assets/front_character_sect_master-D3dyiVmO.webp","./assets/front_character_sword_demon-DDKm0mCx.webp","./assets/front_character_sword_immortal-DlXo7N52.webp","./assets/front_character_sword_spirit-CwNLL0O1.webp","./assets/front_character_taoist_child-CxE7qZfZ.webp","./assets/front_cover_main-CwQjiHPE.webp","./assets/front_dungeon_guixu-CxpEp-dZ.webp","./assets/front_dungeon_guixu_boss-CqgM3Me1.webp","./assets/front_dungeon_jianzhong-DkquoyBx.webp","./assets/front_dungeon_jianzhong_boss-CrYg2ouR.webp","./assets/front_dungeon_yaowang-DMTocNPc.webp","./assets/front_dungeon_yaowang_boss-BdntgLgu.webp","./assets/front_foe_demon-DQ_RPlr4.webp","./assets/front_hero_sword-DHi5tK4B.webp","./assets/front_moment_ascend-DHySmPyC.webp","./assets/front_moment_breakthrough-NHX6s7IY.webp","./assets/front_moment_combat-C_p43eZG.webp","./assets/front_moment_create-D-o-WIxk.webp","./assets/front_scene_chuancheng_mijing-14X4tz9X.webp","./assets/front_scene_dongfu-BJgyN1Gn.webp","./assets/front_scene_fangshi-Bgsu6ATg.webp","./assets/front_scene_huanxin_jing-DBVD80C8.webp","./assets/front_scene_leijie_jing-BRa7BHu_.webp","./assets/front_scene_liandan_fang-D05e0-ic.webp","./assets/front_scene_lingyao_yuan-DhLNlRWE.webp","./assets/front_scene_xianmeng_hunyuan-uYlT1EmY.webp","./assets/front_scene_youming_xueyuan-Cm26p-92.webp","./assets/front_wuxing_huo-DhXX9zYH.webp","./assets/front_wuxing_jin-D4E-CIQX.webp","./assets/front_wuxing_mu-CdnW_jBu.webp","./assets/front_wuxing_shui-DtyPMJ6G.webp","./assets/front_wuxing_tu-BCJuxFeD.webp","./assets/furn_closed_0-BR3KQl1i.webp","./assets/furn_closed_1-q0-Ddmcc.webp","./assets/furn_closed_2-D43VGwDi.webp","./assets/furn_closed_3-DlfRcTti.webp","./assets/furn_open_0-BICmQyqA.webp","./assets/furn_open_1-D6JeCVpn.webp","./assets/furn_open_2-Bb30oQn9.webp","./assets/furn_open_3-pD6HL9wp.webp","./assets/furn_open_4-CZPDKq2y.webp","./assets/furn_open_5-C2MCBOoz.webp","./assets/fx_ascend_01-CKlX88cX.webp","./assets/fx_ascend_02-B0V1FbHx.webp","./assets/fx_ascend_03-0QdO2rgq.webp","./assets/fx_ascend_04-CkFJITIG.webp","./assets/fx_ascend_05-DxODlfS9.webp","./assets/fx_ascend_06-kDqkZgZU.webp","./assets/fx_ascend_07-BtfQ7bC6.webp","./assets/fx_ascend_08-CCJ6NT3u.webp","./assets/fx_breakthrough_01-DjJ8K6s5.webp","./assets/fx_breakthrough_02-BON22uka.webp","./assets/fx_breakthrough_03-Rlwo0a3T.webp","./assets/fx_breakthrough_04-CTpHXcC4.webp","./assets/fx_breakthrough_05--2TolVCO.webp","./assets/fx_breakthrough_06-BIo5HfK1.webp","./assets/fx_breakthrough_07-Ct2LL7tI.webp","./assets/fx_breakthrough_08-j8M9eYzq.webp","./assets/fx_breakthrough_09-BeWkHVW-.webp","./assets/fx_crit_01-BOiNyQom.webp","./assets/fx_crit_02-BcNVqTaG.webp","./assets/fx_crit_03-Cx2NOEJU.webp","./assets/fx_crit_04-BBR9lcuU.webp","./assets/fx_crit_05-C8hIO4Do.webp","./assets/fx_crit_06-BCGmfNWj.webp","./assets/fx_crit_07-Dx7pggtX.webp","./assets/fx_crit_08-DlCQ9sQt.webp","./assets/fx_g1-Ce74X1vi.jpg","./assets/fx_g10-DY7qCOWw.jpg","./assets/fx_g11-Z-MKLHMr.jpg","./assets/fx_g12-BkULJJj6.jpg","./assets/fx_g2-2tGCV6gu.jpg","./assets/fx_g3-CgRA_Pzz.jpg","./assets/fx_g4-5r9pOKgw.jpg","./assets/fx_g5-Bbhgt3Bx.jpg","./assets/fx_g6-fULjj6MO.jpg","./assets/fx_g7-66fVJPkW.jpg","./assets/fx_g8-D1e8nODj.jpg","./assets/fx_g9-Brj-t2xw.jpg","./assets/fx_guard_01-DAORgj0w.webp","./assets/fx_guard_02-CuKZUFbU.webp","./assets/fx_guard_03-D2DQd8XL.webp","./assets/fx_guard_04-D2F7ZSDU.webp","./assets/fx_guard_05-BbEBopJS.webp","./assets/fx_guard_06-BY-aIaJy.webp","./assets/fx_guard_07-BNxPEHvb.webp","./assets/fx_guard_08-Bs3wl2mm.webp","./assets/fx_guard_09-BwBYcsBZ.webp","./assets/fx_heal_01-DtNJQ8Xy.webp","./assets/fx_heal_02-DvfmhJr_.webp","./assets/fx_heal_03-EnshVT6F.webp","./assets/fx_heal_04-B2ZYEjsF.webp","./assets/fx_heal_05-CcyWE_gj.webp","./assets/fx_heal_06-DlhiaWVc.webp","./assets/fx_heal_07-CsUQ0OAo.webp","./assets/fx_heal_08-BC4MO3Cj.webp","./assets/fx_heal_09-B_BH1TVX.webp","./assets/fx_hit_01-D8WmaPFW.webp","./assets/fx_hit_02-Aj56k_ZM.webp","./assets/fx_hit_03-Ce6-HaZC.webp","./assets/fx_hit_04-DX4qUMtQ.webp","./assets/fx_hit_05-CGirQlLa.webp","./assets/fx_hit_06-CYeqWGFR.webp","./assets/fx_hit_07-Bd7ionep.webp","./assets/fx_hit_08-DPQ4b5Yv.webp","./assets/fx_hit_09-BPUf0f0c.webp","./assets/fx_spirit_activate_01-IY6nDQsj.webp","./assets/fx_spirit_activate_02-BQUUqaJS.webp","./assets/fx_spirit_activate_03-BjuZ8WmZ.webp","./assets/fx_spirit_activate_04-BmptKqSW.webp","./assets/fx_spirit_activate_05-BQxk3mkB.webp","./assets/fx_spirit_activate_06-Cq9s7Rkw.webp","./assets/fx_spirit_activate_07-DWY794bE.webp","./assets/fx_spirit_activate_08-QtcjQyOJ.webp","./assets/fx_tribulation_01-iVek1AaY.webp","./assets/fx_tribulation_02-CpjjwsGt.webp","./assets/fx_tribulation_03-CJVwkFBM.webp","./assets/fx_tribulation_04-CKKfoMZE.webp","./assets/fx_tribulation_05-BT-_2UJ5.webp","./assets/fx_tribulation_06-Cb712Bqj.webp","./assets/fx_tribulation_07-BBJnPsib.webp","./assets/fx_tribulation_08-BdOr3Coy.webp","./assets/gold-e9umSGX7.webp","./assets/icon_scroll-DxQVxMJy.jpg","./assets/ink-Bmkvb0Y4.webp","./assets/item_divine-DgPGHUQb.jpg","./assets/item_votive-CrXX49xw.jpg","./assets/jade-CTKZ1ErB.webp","./assets/logo-92U5c5Uu.webp","./assets/market-BdbP9Yi6.jpg","./assets/mat_alchemy-R_YGy5_N.jpg","./assets/mat_array-BLFRK3tM.jpg","./assets/mat_artifact-DcADZp9L.jpg","./assets/mat_beast-DQmS1KvO.jpg","./assets/mat_herb-CZcVrTWM.jpg","./assets/mat_spirit-Cf4bKsEv.jpg","./assets/mat_talisman-DkD4byn4.jpg","./assets/natal_banner-SyduNSaW.jpg","./assets/natal_bell-DwstQSGi.jpg","./assets/natal_mirror-BAN3ZJIK.jpg","./assets/natal_seal-Bu0Qk8QR.jpg","./assets/natal_sword-BtHIglEw.jpg","./assets/npc_bainingshuang-D2uavzOH.jpg","./assets/npc_dengshi-7JbCtOlS.jpg","./assets/npc_fanshu-CARbrwuH.jpg","./assets/npc_fengkou-DNf2Lyhy.jpg","./assets/npc_guqingxuan-D26G_tKv.jpg","./assets/npc_laodao-Dha63N39.jpg","./assets/npc_laomiao-CYRJqK4Z.jpg","./assets/npc_laoshidui-D5ekp5xD.jpg","./assets/npc_laozuzhang-CdQeTD2q.jpg","./assets/npc_luoqianqian-CIpAb7V5.jpg","./assets/npc_luoyin-DF23ZOuu.jpg","./assets/npc_mochen-CavTRxuI.jpg","./assets/npc_peizhao-CdF52JLf.jpg","./assets/npc_popo-BaS5EFCO.jpg","./assets/npc_shenqingheng-DQTf2OCs.jpg","./assets/npc_shenyanzi-DgRRggvg.jpg","./assets/npc_shenzhiyue-BOzr21IH.jpg","./assets/npc_xiewujiu-BcXu46k1.jpg","./assets/npc_yunqi-BOboAVIP.jpg","./assets/org_army-NsdYyNWE.jpg","./assets/org_demon-BS2GmbLS.jpg","./assets/org_fallen-CdvcMAqo.jpg","./assets/org_farm-XOpr1N5g.jpg","./assets/org_hunt-8aL13kJL.jpg","./assets/org_merch-CiIzH1hD.jpg","./assets/org_monk-NLWMcQ9d.jpg","./assets/org_office-Dirn2gET.jpg","./assets/org_orphan-Dq0s4KtQ.jpg","./assets/org_scholar-CBTMqxz2.jpg","./assets/over-BAhwTNZd.jpg","./assets/path_ascend-CUCGI_BJ.jpg","./assets/path_free-CZAXygxz.jpg","./assets/path_guard-B_7V1CU7.jpg","./assets/path_long-Bnu6Qeeh.jpg","./assets/path_revenge-DCGhvOFj.jpg","./assets/path_rule-CArii7c2.jpg","./assets/pill_break-Czlgr11Q.jpg","./assets/pill_cult-Dv5sEW9J.jpg","./assets/pill_cure-C82KK0R2.jpg","./assets/pill_heart-DH_82baP.jpg","./assets/pill_hp-CXUi2CRE.jpg","./assets/pill_hp_big-BlhKAZs9.jpg","./assets/pill_life-D1brGSPl.jpg","./assets/pill_mp-C0E_IClA.jpg","./assets/pillar_0-ZE6gsWgv.jpg","./assets/pillar_1-BF6rm_-X.jpg","./assets/pillar_2-1UNZnOsb.jpg","./assets/pillar_3-iIYs1MJ1.jpg","./assets/pillar_4-G7d_o808.jpg","./assets/pillar_5-3ykI1GSP.jpg","./assets/pillar_6-05IH8th1.jpg","./assets/pillar_7-DuQ42r2X.jpg","./assets/plant_plant_buqi_cao-BH5NXBBF.jpg","./assets/plant_plant_guling_hua-BfqscPU9.jpg","./assets/plant_plant_jidao_guo-B5-J_zWA.jpg","./assets/plant_plant_yuhua_yu-BTr_IQsp.jpg","./assets/rolldown-runtime-P3Pd_6ND.js","./assets/sect-DhMubtVy.jpg","./assets/skill_baigu-jUB6E_UQ.jpg","./assets/skill_dugu-CtUALbYg.jpg","./assets/skill_jianqi-DubhuRMw.jpg","./assets/skill_leiming-C8ZuxUft.jpg","./assets/skill_liehuo-D0oPDmd9.jpg","./assets/skill_luoshi-DB7szd_e.jpg","./assets/skill_mumin-DRky2wIQ.jpg","./assets/skill_shenying-A38eEhwt.jpg","./assets/skill_xuan_zhu-DwLINYQH.jpg","./assets/skill_xue_lian-Br5UwFo0.jpg","./assets/skill_zhentian-CsXmtkrJ.jpg","./assets/skill_zhiquan-BZxb3EC2.jpg","./assets/spirit_combo_badger_leopard-7tM2_3JF.jpg","./assets/spirit_combo_bear_lizard-BQ7udmxe.jpg","./assets/spirit_combo_beetle_snow_rabbit-B2mCGQTj.jpg","./assets/spirit_combo_butterfly_turtle-COhZcQtr.jpg","./assets/spirit_combo_carp_rooster-B4k6cJQv.jpg","./assets/spirit_combo_cat_dragonfly-Dqs2feNC.jpg","./assets/spirit_combo_copper_reed-t1fOriNI.jpg","./assets/spirit_combo_crab_weasel-CKU4p0v0.jpg","./assets/spirit_combo_crane_turtle-Ba7fXfJ0.jpg","./assets/spirit_combo_crow_cricket-_iqJGvpq.jpg","./assets/spirit_combo_firefly_owl-DMAowKod.jpg","./assets/spirit_combo_fox_maple-Md2VUuEP.jpg","./assets/spirit_combo_frog_bat-BQaKZg2z.jpg","./assets/spirit_combo_gecko_finch-B1O0C2Jl.jpg","./assets/spirit_combo_hedgehog_moth-cSTOT3XU.jpg","./assets/spirit_combo_martin_deer-8xVbdoIY.jpg","./assets/spirit_combo_monkey_pheasant-GQfMb4sr.jpg","./assets/spirit_combo_otter_mantis-CDS4NXJc.jpg","./assets/spirit_combo_parrot_ant-CFskwUTZ.jpg","./assets/spirit_combo_rooster_horse-DkKUYJBr.jpg","./assets/spirit_combo_spider_wolf-BIXt-YrT.jpg","./assets/spirit_combo_toad_eagle-Dk9wf9sK.jpg","./assets/spirit_combo_void_yin_yang-Ckjzh_d2.jpg","./assets/spirit_combo_wood_grove-CbGF8DJr.jpg","./assets/spirit_sp_01_green_wood-CMgRgnVC.jpg","./assets/spirit_sp_02_white_crane-CawPjk8N.jpg","./assets/spirit_sp_03_blue_frog-Cy3x_V5Z.jpg","./assets/spirit_sp_04_golden_beetle-DGFj-5xX.jpg","./assets/spirit_sp_05_silver_fox-Df_USvHv.jpg","./assets/spirit_sp_06_red_firefly-Drf-0Z7K.jpg","./assets/spirit_sp_07_jade_snake-BF4JcCd_.jpg","./assets/spirit_sp_08_black_turtle-CNzaR6cH.jpg","./assets/spirit_sp_09_violet_bat-BuZ90G79.jpg","./assets/spirit_sp_10_snow_rabbit-Bw_tK8wq.jpg","./assets/spirit_sp_11_red_maple-FpD9y-MU.jpg","./assets/spirit_sp_12_mist_toad-Co7B9yz-.jpg","./assets/spirit_sp_13_copper_cicada-DyptPvgy.jpg","./assets/spirit_sp_14_iron_hedgehog-0w8FM46P.jpg","./assets/spirit_sp_15_green_parrot-Cdk6RLAd.jpg","./assets/spirit_sp_16_blue_otter-D7Aqd44l.jpg","./assets/spirit_sp_17_golden_mantis-BzpOrBGN.jpg","./assets/spirit_sp_18_white_deer-taZ1tuJs.jpg","./assets/spirit_sp_19_red_lizard-DvzwU5KY.jpg","./assets/spirit_sp_20_star_moth-C98GBlms.jpg","./assets/spirit_sp_21_jade_spider-B-bWPH4v.jpg","./assets/spirit_sp_22_black_wolf-DWgh1Www.jpg","./assets/spirit_sp_23_violet_martin-CkyE5KNQ.jpg","./assets/spirit_sp_24_snow_owl-_q0M3dpi.jpg","./assets/spirit_sp_25_red_carp-DzSk8hQu.jpg","./assets/spirit_sp_26_mist_crab-DVEDNVho.jpg","./assets/spirit_sp_27_copper_goat-DbnmsCJk.jpg","./assets/spirit_sp_28_iron_bear-sbOa9k2z.jpg","./assets/spirit_sp_29_green_lizard-DxZNQO4f.jpg","./assets/spirit_sp_30_blue_butterfly-Cai47TCY.jpg","./assets/spirit_sp_31_golden_rooster-BA8TA2W5.jpg","./assets/spirit_sp_32_white_weasel-BpGipTM2.jpg","./assets/spirit_sp_33_red_ant-CCUZs0jX.jpg","./assets/spirit_sp_34_star_beetle-BrDF9IRM.jpg","./assets/spirit_sp_35_jade_monkey-D0qcuBpO.jpg","./assets/spirit_sp_36_black_crow-q9U40R2u.jpg","./assets/spirit_sp_37_violet_gecko-4ZPv6Ayz.jpg","./assets/spirit_sp_38_snow_cat-DMZzLvt_.jpg","./assets/spirit_sp_39_red_pheasant-C8TmwRjB.jpg","./assets/spirit_sp_40_mist_turtle-8wDpJMoa.jpg","./assets/spirit_sp_41_copper_horse-BDN1QmqH.jpg","./assets/spirit_sp_42_iron_eagle-BhnqH_gv.jpg","./assets/spirit_sp_43_green_finch-C9TmMrcj.jpg","./assets/spirit_sp_44_blue_dragonfly-DNkTDauP.jpg","./assets/spirit_sp_45_golden_toad-CV54He-o.jpg","./assets/spirit_sp_46_white_monkey-BS0I7TAr.jpg","./assets/spirit_sp_47_red_scorpion-DDPI0lh1.jpg","./assets/spirit_sp_48_star_cricket-Bm0__W_-.jpg","./assets/spirit_sp_49_jade_badger-C_r8SrKz.jpg","./assets/spirit_sp_50_black_panther-DO3hAKU6.jpg","./assets/spirit_sp_51_violet_salamander-DTXd8p4u.jpg","./assets/spirit_sp_52_snow_leopard-DNkt-mzX.jpg","./assets/spirit_sp_53_red_turtle-vRGDdxAB.jpg","./assets/spirit_sp_54_mist_bird-Cb1GhnQK.jpg","./assets/spirit_sp_55_copper_dog-BakQ9eUR.jpg","./assets/spirit_sp_56_iron_owl-Bo3-WkV6.jpg","./assets/spirit_sp_57_green_moth-BmyCD2Oz.jpg","./assets/spirit_sp_58_blue_snake-s0yJTF5a.jpg","./assets/spirit_sp_59_void_moth-GsmUm5ir.jpg","./assets/spirit_sp_60_yin_yang_fish-C_9ajEqS.jpg","./assets/st_earth_peak-CMBDLS8A.jpg","./assets/st_earth_vault-CFUF7vDe.jpg","./assets/st_fire_ember-CpPYYdlR.jpg","./assets/st_fire_rising-1Zgab8jy.jpg","./assets/st_formless-C96zTWeT.jpg","./assets/st_lunar-2XuEof4H.jpg","./assets/st_metal_blade-yrSYGomW.jpg","./assets/st_metal_forge-gtxTTc45.jpg","./assets/st_qi_clear-CTfOfEU4.jpg","./assets/st_qi_occult-Do7anb5J.jpg","./assets/st_ritual-BlYvgwvh.jpg","./assets/st_solar-Dfvva3P7.jpg","./assets/st_thunder-ChHlhMCB.jpg","./assets/st_wasteland-Dnz0TDEm.jpg","./assets/st_water_current-CwdFKSn6.jpg","./assets/st_water_depth-PSLkQnWi.jpg","./assets/st_wood_renew-1EqaqkFE.jpg","./assets/temple-DFThN-A9.jpg","./assets/tian_a-CBvlSF7T.jpg","./assets/tian_bing-ChdQyfoR.jpg","./assets/tian_ding-D4ip5yik.jpg","./assets/tian_geng-Ddp4BB4V.jpg","./assets/tian_gui-Dwmvmgfr.jpg","./assets/tian_ji-BEOqsrIb.jpg","./assets/tian_ren-PbHht0Ld.jpg","./assets/tian_wu-Cv4d2Ep0.jpg","./assets/tian_xin-Dwccn9GF.jpg","./assets/tian_yi-CRMJ1C8c.jpg","./assets/tot_an-BAkDbrqU.jpg","./assets/tot_bing-WiwIgO42.jpg","./assets/tot_du-B5GL_UuI.jpg","./assets/tot_feng-DXyO52MA.jpg","./assets/tot_guang-x_5FQBxn.jpg","./assets/tot_gushou-oFS4SDvo.jpg","./assets/tot_hun-CymX3r7H.jpg","./assets/tot_jian-OzQjO8h_.jpg","./assets/tot_lei-CF3T0JKc.jpg","./assets/tot_lv-B3yAYyZ7.jpg","./assets/tot_xue-CW-7U8d4.jpg","./assets/trib_feng-ByD3EeP6.jpg","./assets/trib_gu-Dd7iVF8R.jpg","./assets/trib_huo-DFAL81pl.jpg","./assets/trib_lei-CfW6KNYO.jpg","./assets/trib_shui-mCbVQGnl.jpg","./assets/tx_di-DNinsSiD.jpg","./assets/tx_di2-Ioxf2C9I.jpg","./assets/tx_tian-Bjg8NCH0.jpg","./assets/tx_tian2-mvMwKSaR.jpg","./assets/tx_xian-CO8nP09q.jpg","./assets/ui-art-DRFNGtN9.js","./assets/ui_banner_daozang-DLhYWRXu.webp","./assets/ui_banner_fangshi-DReeowP9.webp","./assets/ui_banner_guchao-DEy7NnyN.webp","./assets/ui_banner_renshi-CFaW2djd.webp","./assets/ui_banner_renwu-coscXoVz.webp","./assets/ui_banner_xingnang-DEiFxq87.webp","./assets/ui_banner_xingshi-C5RRurmv.webp","./assets/ui_empty_bag-z9_5_gCw.webp","./assets/ui_empty_chronicle-CBSNZGlR.webp","./assets/ui_empty_fortune-BmUr8f2h.webp","./assets/ui_empty_gu-C55Guqah.webp","./assets/ui_empty_relation-DMCLClPj.webp","./assets/ui_empty_ruin-QJwBdYFZ.webp","./assets/wild-BrYGHuM3.jpg","./assets/zhou_beiyuan-CXzfHd-r.jpg","./assets/zhou_nanyue-B5IX8k5x.jpg","./assets/zhou_qingyue-xM22fNBZ.jpg","./assets/zhou_xisha-Buicc8BK.jpg","./assets/zhou_zhongzhou-Bf05M-e9.jpg"];
const SCOPE_URL = new URL('./', self.registration.scope);
const INDEX_URL = new URL('./index.html', SCOPE_URL).href;
const PRECACHE_PATHS = new Set(PRECACHE_ASSETS.map((asset) => new URL(asset, SCOPE_URL).pathname));
const API_PREFIXES = ['/auth', '/saves', '/runs', '/leaderboard', '/me', '/healthz'];
const CACHE_PREFIX = 'wendao-web-';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE_ASSETS).catch(async (error) => {
          // 单个预缓存资源缺失不应阻止新版本 SW 启用；清理半成品缓存后降级为在线使用。
          console.warn('问道长生预缓存失败，已跳过离线缓存：', error);
          await caches.delete(CACHE_NAME);
        }),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_ALL') return;
  event.waitUntil(
    (async () => {
      const source = event.source;
      const client =
        source && typeof source.postMessage === 'function'
          ? source
          : event.clientId
            ? await self.clients.get(event.clientId)
            : null;
      const cache = await caches.open(CACHE_NAME);
      let cached = 0;
      try {
        for (let index = 0; index < RUNTIME_ASSETS.length; index += 8) {
          const batch = RUNTIME_ASSETS.slice(index, index + 8);
          await cache.addAll(batch);
          cached += batch.length;
          client?.postMessage({ type: 'CACHE_PROGRESS', cached, total: RUNTIME_ASSETS.length });
        }
        client?.postMessage({ type: 'CACHE_ALL_DONE', cached, total: RUNTIME_ASSETS.length });
      } catch (error) {
        client?.postMessage({
          type: 'CACHE_ALL_ERROR',
          cached,
          total: RUNTIME_ASSETS.length,
          message: String(error),
        });
      }
    })(),
  );
});

function isApiRequest(url) {
  return API_PREFIXES.some(
    (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
  );
}

function isDevelopmentRequest(url) {
  return (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('t')
  );
}

function isStaticAsset(url) {
  const assetsUrl = new URL('./assets/', SCOPE_URL);
  return url.pathname.startsWith(assetsUrl.pathname) || PRECACHE_PATHS.has(url.pathname);
}

async function cacheResponse(request, response) {
  if (!response.ok || response.type !== 'basic') return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isApiRequest(url) || isDevelopmentRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && response.type === 'basic') {
            const cache = await caches.open(CACHE_NAME);
            await Promise.all([
              cache.put(request, response.clone()),
              cache.put(INDEX_URL, response.clone()),
            ]);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) || (await cache.match(INDEX_URL)) || Response.error();
        }),
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then(async (response) => {
            await cacheResponse(request, response);
            return response;
          }),
      ),
    );
  }
});
