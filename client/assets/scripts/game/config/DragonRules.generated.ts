/** 由 tools/export_dragon_rules.py 生成，回放和养成展示共用。 */
type DragonValues = Readonly<Record<number, number>>;
type Table<T> = Readonly<Record<number, Readonly<T>>>;

export const DRAGON_RULES: {
    readonly rechargeUnit: string;
    readonly levels: Table<{ index: number; level: number; stage: number; relicUnlock: number; nameKey: number; ability: DragonValues; costs: DragonValues }>;
    readonly relics: Table<{ id: number; kind: number; star: number; rare: number; next: number; skill: number; iconId: number; featureKey: number; ability: DragonValues; costs: DragonValues; sell: number }>;
    readonly rooms: Table<{ level: number; speed: number; heroes: number; recharge: number }>;
    readonly remains: Table<{ itemId: number; type: number; tier: number; points: number; price: number }>;
    readonly chances: Table<{ group: number; weight: number; min: number; max: number }[]>;
    readonly rewards: Table<{ itemId: number; weight: number }[]>;
    readonly shop: Readonly<{ itemId: number; price: number; limit: number }>;
} = {
    "rechargeUnit": "CNY_MINOR",
    "levels": {
        "1": {
            "index": 1,
            "level": 1,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 0,
                "224": 0,
                "223": 0,
                "101": 0
            },
            "costs": {
                "900001": 100000,
                "902001": 5
            }
        },
        "2": {
            "index": 2,
            "level": 2,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 173,
                "224": 18,
                "223": 641,
                "101": 22
            },
            "costs": {
                "900001": 120000,
                "902001": 6
            }
        },
        "3": {
            "index": 3,
            "level": 3,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 188,
                "224": 21,
                "223": 700,
                "101": 23
            },
            "costs": {
                "900001": 120000,
                "902001": 6
            }
        },
        "4": {
            "index": 4,
            "level": 4,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 204,
                "224": 23,
                "223": 758,
                "101": 24
            },
            "costs": {
                "900001": 140000,
                "902001": 7
            }
        },
        "5": {
            "index": 5,
            "level": 5,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 220,
                "224": 26,
                "223": 817,
                "101": 25
            },
            "costs": {
                "900001": 140000,
                "902001": 7
            }
        },
        "6": {
            "index": 6,
            "level": 6,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 236,
                "224": 28,
                "223": 875,
                "101": 26
            },
            "costs": {
                "900001": 160000,
                "902001": 8
            }
        },
        "7": {
            "index": 7,
            "level": 7,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 251,
                "224": 30,
                "223": 934,
                "101": 27
            },
            "costs": {
                "900001": 160000,
                "902001": 8
            }
        },
        "8": {
            "index": 8,
            "level": 8,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 267,
                "224": 33,
                "223": 992,
                "101": 28
            },
            "costs": {
                "900001": 180000,
                "902001": 9
            }
        },
        "9": {
            "index": 9,
            "level": 9,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 283,
                "224": 35,
                "223": 1051,
                "101": 29
            },
            "costs": {
                "900001": 180000,
                "902001": 9
            }
        },
        "10": {
            "index": 10,
            "level": 10,
            "stage": 0,
            "relicUnlock": 1,
            "nameKey": 74570,
            "ability": {
                "220": 299,
                "224": 37,
                "223": 1109,
                "101": 30
            },
            "costs": {
                "902002": 10,
                "902001": 30
            }
        },
        "11": {
            "index": 11,
            "level": 10,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 327,
                "224": 37,
                "223": 1215,
                "101": 30
            },
            "costs": {
                "900001": 200000,
                "902001": 10
            }
        },
        "12": {
            "index": 12,
            "level": 11,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 346,
                "224": 40,
                "223": 1285,
                "101": 31
            },
            "costs": {
                "900001": 200000,
                "902001": 10
            }
        },
        "13": {
            "index": 13,
            "level": 12,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 365,
                "224": 42,
                "223": 1355,
                "101": 32
            },
            "costs": {
                "900001": 220000,
                "902001": 11
            }
        },
        "14": {
            "index": 14,
            "level": 13,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 384,
                "224": 45,
                "223": 1425,
                "101": 33
            },
            "costs": {
                "900001": 220000,
                "902001": 11
            }
        },
        "15": {
            "index": 15,
            "level": 14,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 403,
                "224": 47,
                "223": 1495,
                "101": 34
            },
            "costs": {
                "900001": 240000,
                "902001": 12
            }
        },
        "16": {
            "index": 16,
            "level": 15,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 421,
                "224": 49,
                "223": 1566,
                "101": 35
            },
            "costs": {
                "900001": 240000,
                "902001": 12
            }
        },
        "17": {
            "index": 17,
            "level": 16,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 440,
                "224": 52,
                "223": 1636,
                "101": 37
            },
            "costs": {
                "900001": 260000,
                "902001": 13
            }
        },
        "18": {
            "index": 18,
            "level": 17,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 459,
                "224": 54,
                "223": 1706,
                "101": 38
            },
            "costs": {
                "900001": 260000,
                "902001": 13
            }
        },
        "19": {
            "index": 19,
            "level": 18,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 478,
                "224": 56,
                "223": 1776,
                "101": 39
            },
            "costs": {
                "900001": 280000,
                "902001": 14
            }
        },
        "20": {
            "index": 20,
            "level": 19,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 497,
                "224": 59,
                "223": 1846,
                "101": 40
            },
            "costs": {
                "900001": 280000,
                "902001": 14
            }
        },
        "21": {
            "index": 21,
            "level": 20,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 516,
                "224": 61,
                "223": 1917,
                "101": 41
            },
            "costs": {
                "900001": 300000,
                "902001": 15
            }
        },
        "22": {
            "index": 22,
            "level": 21,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 535,
                "224": 64,
                "223": 1987,
                "101": 42
            },
            "costs": {
                "900001": 300000,
                "902001": 15
            }
        },
        "23": {
            "index": 23,
            "level": 22,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 554,
                "224": 66,
                "223": 2057,
                "101": 43
            },
            "costs": {
                "900001": 320000,
                "902001": 16
            }
        },
        "24": {
            "index": 24,
            "level": 23,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 573,
                "224": 68,
                "223": 2127,
                "101": 44
            },
            "costs": {
                "900001": 320000,
                "902001": 16
            }
        },
        "25": {
            "index": 25,
            "level": 24,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 591,
                "224": 71,
                "223": 2197,
                "101": 45
            },
            "costs": {
                "900001": 340000,
                "902001": 17
            }
        },
        "26": {
            "index": 26,
            "level": 25,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 610,
                "224": 73,
                "223": 2268,
                "101": 46
            },
            "costs": {
                "900001": 340000,
                "902001": 17
            }
        },
        "27": {
            "index": 27,
            "level": 26,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 629,
                "224": 76,
                "223": 2338,
                "101": 47
            },
            "costs": {
                "900001": 360000,
                "902001": 18
            }
        },
        "28": {
            "index": 28,
            "level": 27,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 648,
                "224": 78,
                "223": 2408,
                "101": 48
            },
            "costs": {
                "900001": 360000,
                "902001": 18
            }
        },
        "29": {
            "index": 29,
            "level": 28,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 667,
                "224": 80,
                "223": 2478,
                "101": 49
            },
            "costs": {
                "900001": 380000,
                "902001": 19
            }
        },
        "30": {
            "index": 30,
            "level": 29,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 686,
                "224": 83,
                "223": 2548,
                "101": 50
            },
            "costs": {
                "900001": 380000,
                "902001": 19
            }
        },
        "31": {
            "index": 31,
            "level": 30,
            "stage": 1,
            "relicUnlock": 2,
            "nameKey": 74571,
            "ability": {
                "220": 705,
                "224": 85,
                "223": 2618,
                "101": 51
            },
            "costs": {
                "902002": 20,
                "902001": 60
            }
        },
        "32": {
            "index": 32,
            "level": 30,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 869,
                "224": 85,
                "223": 3229,
                "101": 51
            },
            "costs": {
                "900001": 400000,
                "902001": 20
            }
        },
        "33": {
            "index": 33,
            "level": 31,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 894,
                "224": 87,
                "223": 3320,
                "101": 52
            },
            "costs": {
                "900001": 400000,
                "902001": 20
            }
        },
        "34": {
            "index": 34,
            "level": 32,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 918,
                "224": 90,
                "223": 3412,
                "101": 53
            },
            "costs": {
                "900001": 420000,
                "902001": 21
            }
        },
        "35": {
            "index": 35,
            "level": 33,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 943,
                "224": 92,
                "223": 3503,
                "101": 54
            },
            "costs": {
                "900001": 420000,
                "902001": 21
            }
        },
        "36": {
            "index": 36,
            "level": 34,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 967,
                "224": 95,
                "223": 3594,
                "101": 55
            },
            "costs": {
                "900001": 440000,
                "902001": 22
            }
        },
        "37": {
            "index": 37,
            "level": 35,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 992,
                "224": 97,
                "223": 3685,
                "101": 56
            },
            "costs": {
                "900001": 440000,
                "902001": 22
            }
        },
        "38": {
            "index": 38,
            "level": 36,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1016,
                "224": 99,
                "223": 3777,
                "101": 57
            },
            "costs": {
                "900001": 460000,
                "902001": 23
            }
        },
        "39": {
            "index": 39,
            "level": 37,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1041,
                "224": 102,
                "223": 3868,
                "101": 58
            },
            "costs": {
                "900001": 460000,
                "902001": 23
            }
        },
        "40": {
            "index": 40,
            "level": 38,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1066,
                "224": 104,
                "223": 3959,
                "101": 59
            },
            "costs": {
                "900001": 480000,
                "902001": 24
            }
        },
        "41": {
            "index": 41,
            "level": 39,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1090,
                "224": 106,
                "223": 4050,
                "101": 60
            },
            "costs": {
                "900001": 480000,
                "902001": 24
            }
        },
        "42": {
            "index": 42,
            "level": 40,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1115,
                "224": 109,
                "223": 4142,
                "101": 61
            },
            "costs": {
                "900001": 500000,
                "902001": 25
            }
        },
        "43": {
            "index": 43,
            "level": 41,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1139,
                "224": 111,
                "223": 4233,
                "101": 62
            },
            "costs": {
                "900001": 500000,
                "902001": 25
            }
        },
        "44": {
            "index": 44,
            "level": 42,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1164,
                "224": 114,
                "223": 4324,
                "101": 63
            },
            "costs": {
                "900001": 520000,
                "902001": 26
            }
        },
        "45": {
            "index": 45,
            "level": 43,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1188,
                "224": 116,
                "223": 4415,
                "101": 64
            },
            "costs": {
                "900001": 520000,
                "902001": 26
            }
        },
        "46": {
            "index": 46,
            "level": 44,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1213,
                "224": 118,
                "223": 4507,
                "101": 66
            },
            "costs": {
                "900001": 540000,
                "902001": 27
            }
        },
        "47": {
            "index": 47,
            "level": 45,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1237,
                "224": 121,
                "223": 4598,
                "101": 67
            },
            "costs": {
                "900001": 540000,
                "902001": 27
            }
        },
        "48": {
            "index": 48,
            "level": 46,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1262,
                "224": 123,
                "223": 4689,
                "101": 68
            },
            "costs": {
                "900001": 560000,
                "902001": 28
            }
        },
        "49": {
            "index": 49,
            "level": 47,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1287,
                "224": 126,
                "223": 4780,
                "101": 69
            },
            "costs": {
                "900001": 560000,
                "902001": 28
            }
        },
        "50": {
            "index": 50,
            "level": 48,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1311,
                "224": 128,
                "223": 4872,
                "101": 70
            },
            "costs": {
                "900001": 580000,
                "902001": 29
            }
        },
        "51": {
            "index": 51,
            "level": 49,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1336,
                "224": 130,
                "223": 4963,
                "101": 71
            },
            "costs": {
                "900001": 580000,
                "902001": 29
            }
        },
        "52": {
            "index": 52,
            "level": 50,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1360,
                "224": 133,
                "223": 5054,
                "101": 72
            },
            "costs": {
                "900001": 580000,
                "902001": 29
            }
        },
        "53": {
            "index": 53,
            "level": 51,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1385,
                "224": 135,
                "223": 5145,
                "101": 73
            },
            "costs": {
                "900001": 580000,
                "902001": 29
            }
        },
        "54": {
            "index": 54,
            "level": 52,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1409,
                "224": 137,
                "223": 5236,
                "101": 74
            },
            "costs": {
                "900001": 600000,
                "902001": 30
            }
        },
        "55": {
            "index": 55,
            "level": 53,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1434,
                "224": 140,
                "223": 5328,
                "101": 75
            },
            "costs": {
                "900001": 600000,
                "902001": 30
            }
        },
        "56": {
            "index": 56,
            "level": 54,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1458,
                "224": 142,
                "223": 5419,
                "101": 76
            },
            "costs": {
                "900001": 620000,
                "902001": 31
            }
        },
        "57": {
            "index": 57,
            "level": 55,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1483,
                "224": 145,
                "223": 5510,
                "101": 77
            },
            "costs": {
                "900001": 620000,
                "902001": 31
            }
        },
        "58": {
            "index": 58,
            "level": 56,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1508,
                "224": 147,
                "223": 5601,
                "101": 78
            },
            "costs": {
                "900001": 640000,
                "902001": 32
            }
        },
        "59": {
            "index": 59,
            "level": 57,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1532,
                "224": 149,
                "223": 5693,
                "101": 79
            },
            "costs": {
                "900001": 640000,
                "902001": 32
            }
        },
        "60": {
            "index": 60,
            "level": 58,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1557,
                "224": 152,
                "223": 5784,
                "101": 80
            },
            "costs": {
                "900001": 660000,
                "902001": 33
            }
        },
        "61": {
            "index": 61,
            "level": 59,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1581,
                "224": 154,
                "223": 5875,
                "101": 81
            },
            "costs": {
                "900001": 660000,
                "902001": 33
            }
        },
        "62": {
            "index": 62,
            "level": 60,
            "stage": 2,
            "relicUnlock": 3,
            "nameKey": 74572,
            "ability": {
                "220": 1606,
                "224": 157,
                "223": 5966,
                "101": 82
            },
            "costs": {
                "902002": 40,
                "902001": 120
            }
        },
        "63": {
            "index": 63,
            "level": 60,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2040,
                "224": 157,
                "223": 7581,
                "101": 82
            },
            "costs": {
                "900001": 680000,
                "902001": 34
            }
        },
        "64": {
            "index": 64,
            "level": 61,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2072,
                "224": 159,
                "223": 7700,
                "101": 83
            },
            "costs": {
                "900001": 680000,
                "902001": 34
            }
        },
        "65": {
            "index": 65,
            "level": 62,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2104,
                "224": 161,
                "223": 7819,
                "101": 84
            },
            "costs": {
                "900001": 700000,
                "902001": 35
            }
        },
        "66": {
            "index": 66,
            "level": 63,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2136,
                "224": 164,
                "223": 7937,
                "101": 85
            },
            "costs": {
                "900001": 700000,
                "902001": 35
            }
        },
        "67": {
            "index": 67,
            "level": 64,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2168,
                "224": 166,
                "223": 8056,
                "101": 86
            },
            "costs": {
                "900001": 720000,
                "902001": 36
            }
        },
        "68": {
            "index": 68,
            "level": 65,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2200,
                "224": 168,
                "223": 8175,
                "101": 87
            },
            "costs": {
                "900001": 720000,
                "902001": 36
            }
        },
        "69": {
            "index": 69,
            "level": 66,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2232,
                "224": 171,
                "223": 8293,
                "101": 88
            },
            "costs": {
                "900001": 740000,
                "902001": 37
            }
        },
        "70": {
            "index": 70,
            "level": 67,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2264,
                "224": 173,
                "223": 8412,
                "101": 89
            },
            "costs": {
                "900001": 740000,
                "902001": 37
            }
        },
        "71": {
            "index": 71,
            "level": 68,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2296,
                "224": 176,
                "223": 8530,
                "101": 90
            },
            "costs": {
                "900001": 760000,
                "902001": 38
            }
        },
        "72": {
            "index": 72,
            "level": 69,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2328,
                "224": 178,
                "223": 8649,
                "101": 91
            },
            "costs": {
                "900001": 760000,
                "902001": 38
            }
        },
        "73": {
            "index": 73,
            "level": 70,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2360,
                "224": 180,
                "223": 8768,
                "101": 92
            },
            "costs": {
                "900001": 780000,
                "902001": 39
            }
        },
        "74": {
            "index": 74,
            "level": 71,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2391,
                "224": 183,
                "223": 8886,
                "101": 93
            },
            "costs": {
                "900001": 780000,
                "902001": 39
            }
        },
        "75": {
            "index": 75,
            "level": 72,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2423,
                "224": 185,
                "223": 9005,
                "101": 95
            },
            "costs": {
                "900001": 800000,
                "902001": 40
            }
        },
        "76": {
            "index": 76,
            "level": 73,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2455,
                "224": 187,
                "223": 9124,
                "101": 96
            },
            "costs": {
                "900001": 800000,
                "902001": 40
            }
        },
        "77": {
            "index": 77,
            "level": 74,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2487,
                "224": 190,
                "223": 9242,
                "101": 97
            },
            "costs": {
                "900001": 820000,
                "902001": 41
            }
        },
        "78": {
            "index": 78,
            "level": 75,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2519,
                "224": 192,
                "223": 9361,
                "101": 98
            },
            "costs": {
                "900001": 820000,
                "902001": 41
            }
        },
        "79": {
            "index": 79,
            "level": 76,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2551,
                "224": 195,
                "223": 9479,
                "101": 99
            },
            "costs": {
                "900001": 840000,
                "902001": 42
            }
        },
        "80": {
            "index": 80,
            "level": 77,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2583,
                "224": 197,
                "223": 9598,
                "101": 100
            },
            "costs": {
                "900001": 840000,
                "902001": 42
            }
        },
        "81": {
            "index": 81,
            "level": 78,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2615,
                "224": 199,
                "223": 9717,
                "101": 101
            },
            "costs": {
                "900001": 860000,
                "902001": 43
            }
        },
        "82": {
            "index": 82,
            "level": 79,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2647,
                "224": 202,
                "223": 9835,
                "101": 102
            },
            "costs": {
                "900001": 860000,
                "902001": 43
            }
        },
        "83": {
            "index": 83,
            "level": 80,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2679,
                "224": 204,
                "223": 9954,
                "101": 103
            },
            "costs": {
                "900001": 880000,
                "902001": 44
            }
        },
        "84": {
            "index": 84,
            "level": 81,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2711,
                "224": 207,
                "223": 10072,
                "101": 104
            },
            "costs": {
                "900001": 880000,
                "902001": 44
            }
        },
        "85": {
            "index": 85,
            "level": 82,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2743,
                "224": 209,
                "223": 10191,
                "101": 105
            },
            "costs": {
                "900001": 900000,
                "902001": 45
            }
        },
        "86": {
            "index": 86,
            "level": 83,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2775,
                "224": 211,
                "223": 10310,
                "101": 106
            },
            "costs": {
                "900001": 900000,
                "902001": 45
            }
        },
        "87": {
            "index": 87,
            "level": 84,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2806,
                "224": 214,
                "223": 10428,
                "101": 107
            },
            "costs": {
                "900001": 920000,
                "902001": 46
            }
        },
        "88": {
            "index": 88,
            "level": 85,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2838,
                "224": 216,
                "223": 10547,
                "101": 108
            },
            "costs": {
                "900001": 920000,
                "902001": 46
            }
        },
        "89": {
            "index": 89,
            "level": 86,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2870,
                "224": 218,
                "223": 10666,
                "101": 109
            },
            "costs": {
                "900001": 940000,
                "902001": 47
            }
        },
        "90": {
            "index": 90,
            "level": 87,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2902,
                "224": 221,
                "223": 10784,
                "101": 110
            },
            "costs": {
                "900001": 940000,
                "902001": 47
            }
        },
        "91": {
            "index": 91,
            "level": 88,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2934,
                "224": 223,
                "223": 10903,
                "101": 111
            },
            "costs": {
                "900001": 960000,
                "902001": 48
            }
        },
        "92": {
            "index": 92,
            "level": 89,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2966,
                "224": 226,
                "223": 11021,
                "101": 112
            },
            "costs": {
                "900001": 960000,
                "902001": 48
            }
        },
        "93": {
            "index": 93,
            "level": 90,
            "stage": 3,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 2998,
                "224": 228,
                "223": 11140,
                "101": 113
            },
            "costs": {
                "902002": 60,
                "902001": 180
            }
        },
        "94": {
            "index": 94,
            "level": 90,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4134,
                "224": 228,
                "223": 15363,
                "101": 113
            },
            "costs": {
                "900001": 980000,
                "902001": 49
            }
        },
        "95": {
            "index": 95,
            "level": 91,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4179,
                "224": 230,
                "223": 15529,
                "101": 114
            },
            "costs": {
                "900001": 980000,
                "902001": 49
            }
        },
        "96": {
            "index": 96,
            "level": 92,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4224,
                "224": 233,
                "223": 15695,
                "101": 115
            },
            "costs": {
                "900001": 1000000,
                "902001": 50
            }
        },
        "97": {
            "index": 97,
            "level": 93,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4268,
                "224": 235,
                "223": 15861,
                "101": 116
            },
            "costs": {
                "900001": 1000000,
                "902001": 50
            }
        },
        "98": {
            "index": 98,
            "level": 94,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4313,
                "224": 237,
                "223": 16027,
                "101": 117
            },
            "costs": {
                "900001": 1020000,
                "902001": 51
            }
        },
        "99": {
            "index": 99,
            "level": 95,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4358,
                "224": 240,
                "223": 16193,
                "101": 118
            },
            "costs": {
                "900001": 1020000,
                "902001": 51
            }
        },
        "100": {
            "index": 100,
            "level": 96,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4403,
                "224": 242,
                "223": 16359,
                "101": 119
            },
            "costs": {
                "900001": 1040000,
                "902001": 52
            }
        },
        "101": {
            "index": 101,
            "level": 97,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4447,
                "224": 245,
                "223": 16525,
                "101": 120
            },
            "costs": {
                "900001": 1040000,
                "902001": 52
            }
        },
        "102": {
            "index": 102,
            "level": 98,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4492,
                "224": 247,
                "223": 16691,
                "101": 121
            },
            "costs": {
                "900001": 1060000,
                "902001": 53
            }
        },
        "103": {
            "index": 103,
            "level": 99,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4537,
                "224": 249,
                "223": 16857,
                "101": 122
            },
            "costs": {
                "900001": 1060000,
                "902001": 53
            }
        },
        "104": {
            "index": 104,
            "level": 100,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4581,
                "224": 252,
                "223": 17023,
                "101": 124
            },
            "costs": {
                "900001": 1080000,
                "902001": 54
            }
        },
        "105": {
            "index": 105,
            "level": 101,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4626,
                "224": 254,
                "223": 17190,
                "101": 125
            },
            "costs": {
                "900001": 1080000,
                "902001": 54
            }
        },
        "106": {
            "index": 106,
            "level": 102,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4671,
                "224": 257,
                "223": 17356,
                "101": 126
            },
            "costs": {
                "900001": 1100000,
                "902001": 55
            }
        },
        "107": {
            "index": 107,
            "level": 103,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4715,
                "224": 259,
                "223": 17522,
                "101": 127
            },
            "costs": {
                "900001": 1100000,
                "902001": 55
            }
        },
        "108": {
            "index": 108,
            "level": 104,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4760,
                "224": 261,
                "223": 17688,
                "101": 128
            },
            "costs": {
                "900001": 1120000,
                "902001": 56
            }
        },
        "109": {
            "index": 109,
            "level": 105,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4805,
                "224": 264,
                "223": 17854,
                "101": 129
            },
            "costs": {
                "900001": 1120000,
                "902001": 56
            }
        },
        "110": {
            "index": 110,
            "level": 106,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4849,
                "224": 266,
                "223": 18020,
                "101": 130
            },
            "costs": {
                "900001": 1140000,
                "902001": 57
            }
        },
        "111": {
            "index": 111,
            "level": 107,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4894,
                "224": 268,
                "223": 18186,
                "101": 131
            },
            "costs": {
                "900001": 1140000,
                "902001": 57
            }
        },
        "112": {
            "index": 112,
            "level": 108,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4939,
                "224": 271,
                "223": 18352,
                "101": 132
            },
            "costs": {
                "900001": 1160000,
                "902001": 58
            }
        },
        "113": {
            "index": 113,
            "level": 109,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 4984,
                "224": 273,
                "223": 18518,
                "101": 133
            },
            "costs": {
                "900001": 1160000,
                "902001": 58
            }
        },
        "114": {
            "index": 114,
            "level": 110,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5028,
                "224": 276,
                "223": 18684,
                "101": 134
            },
            "costs": {
                "900001": 1180000,
                "902001": 59
            }
        },
        "115": {
            "index": 115,
            "level": 111,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5073,
                "224": 278,
                "223": 18850,
                "101": 135
            },
            "costs": {
                "900001": 1180000,
                "902001": 59
            }
        },
        "116": {
            "index": 116,
            "level": 112,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5118,
                "224": 280,
                "223": 19016,
                "101": 136
            },
            "costs": {
                "900001": 1200000,
                "902001": 60
            }
        },
        "117": {
            "index": 117,
            "level": 113,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5162,
                "224": 283,
                "223": 19182,
                "101": 137
            },
            "costs": {
                "900001": 1200000,
                "902001": 60
            }
        },
        "118": {
            "index": 118,
            "level": 114,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5207,
                "224": 285,
                "223": 19348,
                "101": 138
            },
            "costs": {
                "900001": 1220000,
                "902001": 61
            }
        },
        "119": {
            "index": 119,
            "level": 115,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5252,
                "224": 287,
                "223": 19514,
                "101": 139
            },
            "costs": {
                "900001": 1220000,
                "902001": 61
            }
        },
        "120": {
            "index": 120,
            "level": 116,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5296,
                "224": 290,
                "223": 19681,
                "101": 140
            },
            "costs": {
                "900001": 1240000,
                "902001": 62
            }
        },
        "121": {
            "index": 121,
            "level": 117,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5341,
                "224": 292,
                "223": 19847,
                "101": 141
            },
            "costs": {
                "900001": 1240000,
                "902001": 62
            }
        },
        "122": {
            "index": 122,
            "level": 118,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5386,
                "224": 295,
                "223": 20013,
                "101": 142
            },
            "costs": {
                "900001": 1260000,
                "902001": 63
            }
        },
        "123": {
            "index": 123,
            "level": 119,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5430,
                "224": 297,
                "223": 20179,
                "101": 143
            },
            "costs": {
                "900001": 1260000,
                "902001": 63
            }
        },
        "124": {
            "index": 124,
            "level": 120,
            "stage": 4,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 5475,
                "224": 299,
                "223": 20345,
                "101": 144
            },
            "costs": {
                "902002": 80,
                "902001": 240
            }
        },
        "125": {
            "index": 125,
            "level": 120,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8400,
                "224": 299,
                "223": 31214,
                "101": 144
            },
            "costs": {
                "900001": 1280000,
                "902001": 64
            }
        },
        "126": {
            "index": 126,
            "level": 121,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8469,
                "224": 302,
                "223": 31471,
                "101": 145
            },
            "costs": {
                "900001": 1280000,
                "902001": 64
            }
        },
        "127": {
            "index": 127,
            "level": 122,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8539,
                "224": 304,
                "223": 31729,
                "101": 146
            },
            "costs": {
                "900001": 1300000,
                "902001": 65
            }
        },
        "128": {
            "index": 128,
            "level": 123,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8608,
                "224": 307,
                "223": 31986,
                "101": 147
            },
            "costs": {
                "900001": 1300000,
                "902001": 65
            }
        },
        "129": {
            "index": 129,
            "level": 124,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8677,
                "224": 309,
                "223": 32243,
                "101": 148
            },
            "costs": {
                "900001": 1320000,
                "902001": 66
            }
        },
        "130": {
            "index": 130,
            "level": 125,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8746,
                "224": 311,
                "223": 32501,
                "101": 149
            },
            "costs": {
                "900001": 1320000,
                "902001": 66
            }
        },
        "131": {
            "index": 131,
            "level": 126,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8816,
                "224": 314,
                "223": 32758,
                "101": 150
            },
            "costs": {
                "900001": 1340000,
                "902001": 67
            }
        },
        "132": {
            "index": 132,
            "level": 127,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8885,
                "224": 316,
                "223": 33016,
                "101": 151
            },
            "costs": {
                "900001": 1340000,
                "902001": 67
            }
        },
        "133": {
            "index": 133,
            "level": 128,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 8954,
                "224": 318,
                "223": 33273,
                "101": 153
            },
            "costs": {
                "900001": 1360000,
                "902001": 68
            }
        },
        "134": {
            "index": 134,
            "level": 129,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9023,
                "224": 321,
                "223": 33530,
                "101": 154
            },
            "costs": {
                "900001": 1360000,
                "902001": 68
            }
        },
        "135": {
            "index": 135,
            "level": 130,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9093,
                "224": 323,
                "223": 33788,
                "101": 155
            },
            "costs": {
                "900001": 1380000,
                "902001": 69
            }
        },
        "136": {
            "index": 136,
            "level": 131,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9162,
                "224": 326,
                "223": 34045,
                "101": 156
            },
            "costs": {
                "900001": 1380000,
                "902001": 69
            }
        },
        "137": {
            "index": 137,
            "level": 132,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9231,
                "224": 328,
                "223": 34303,
                "101": 157
            },
            "costs": {
                "900001": 1400000,
                "902001": 70
            }
        },
        "138": {
            "index": 138,
            "level": 133,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9301,
                "224": 330,
                "223": 34560,
                "101": 158
            },
            "costs": {
                "900001": 1400000,
                "902001": 70
            }
        },
        "139": {
            "index": 139,
            "level": 134,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9370,
                "224": 333,
                "223": 34817,
                "101": 159
            },
            "costs": {
                "900001": 1420000,
                "902001": 71
            }
        },
        "140": {
            "index": 140,
            "level": 135,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9439,
                "224": 335,
                "223": 35075,
                "101": 160
            },
            "costs": {
                "900001": 1420000,
                "902001": 71
            }
        },
        "141": {
            "index": 141,
            "level": 136,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9508,
                "224": 337,
                "223": 35332,
                "101": 161
            },
            "costs": {
                "900001": 1440000,
                "902001": 72
            }
        },
        "142": {
            "index": 142,
            "level": 137,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9578,
                "224": 340,
                "223": 35590,
                "101": 162
            },
            "costs": {
                "900001": 1440000,
                "902001": 72
            }
        },
        "143": {
            "index": 143,
            "level": 138,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9647,
                "224": 342,
                "223": 35847,
                "101": 163
            },
            "costs": {
                "900001": 1460000,
                "902001": 73
            }
        },
        "144": {
            "index": 144,
            "level": 139,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9716,
                "224": 345,
                "223": 36104,
                "101": 164
            },
            "costs": {
                "900001": 1460000,
                "902001": 73
            }
        },
        "145": {
            "index": 145,
            "level": 140,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9785,
                "224": 347,
                "223": 36362,
                "101": 165
            },
            "costs": {
                "900001": 1480000,
                "902001": 74
            }
        },
        "146": {
            "index": 146,
            "level": 141,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9855,
                "224": 349,
                "223": 36619,
                "101": 166
            },
            "costs": {
                "900001": 1480000,
                "902001": 74
            }
        },
        "147": {
            "index": 147,
            "level": 142,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9924,
                "224": 352,
                "223": 36877,
                "101": 167
            },
            "costs": {
                "900001": 1500000,
                "902001": 75
            }
        },
        "148": {
            "index": 148,
            "level": 143,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 9993,
                "224": 354,
                "223": 37134,
                "101": 168
            },
            "costs": {
                "900001": 1500000,
                "902001": 75
            }
        },
        "149": {
            "index": 149,
            "level": 144,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 10063,
                "224": 357,
                "223": 37391,
                "101": 169
            },
            "costs": {
                "900001": 1520000,
                "902001": 76
            }
        },
        "150": {
            "index": 150,
            "level": 145,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 10132,
                "224": 359,
                "223": 37649,
                "101": 170
            },
            "costs": {
                "900001": 1520000,
                "902001": 76
            }
        },
        "151": {
            "index": 151,
            "level": 146,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 10201,
                "224": 361,
                "223": 37906,
                "101": 171
            },
            "costs": {
                "900001": 1540000,
                "902001": 77
            }
        },
        "152": {
            "index": 152,
            "level": 147,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 10270,
                "224": 364,
                "223": 38164,
                "101": 172
            },
            "costs": {
                "900001": 1540000,
                "902001": 77
            }
        },
        "153": {
            "index": 153,
            "level": 148,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 10340,
                "224": 366,
                "223": 38421,
                "101": 173
            },
            "costs": {
                "900001": 1560000,
                "902001": 78
            }
        },
        "154": {
            "index": 154,
            "level": 149,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 10409,
                "224": 368,
                "223": 38678,
                "101": 174
            },
            "costs": {
                "900001": 1560000,
                "902001": 78
            }
        },
        "155": {
            "index": 155,
            "level": 150,
            "stage": 5,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 10478,
                "224": 371,
                "223": 38936,
                "101": 175
            },
            "costs": {
                "902002": 100,
                "902001": 300
            }
        },
        "156": {
            "index": 156,
            "level": 150,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 17703,
                "224": 371,
                "223": 65783,
                "101": 175
            },
            "costs": {
                "900001": 1580000,
                "902001": 79
            }
        },
        "157": {
            "index": 157,
            "level": 151,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 17821,
                "224": 373,
                "223": 66220,
                "101": 176
            },
            "costs": {
                "900001": 1580000,
                "902001": 79
            }
        },
        "158": {
            "index": 158,
            "level": 152,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 17938,
                "224": 376,
                "223": 66658,
                "101": 177
            },
            "costs": {
                "900001": 1600000,
                "902001": 80
            }
        },
        "159": {
            "index": 159,
            "level": 153,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18056,
                "224": 378,
                "223": 67095,
                "101": 178
            },
            "costs": {
                "900001": 1600000,
                "902001": 80
            }
        },
        "160": {
            "index": 160,
            "level": 154,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18174,
                "224": 380,
                "223": 67533,
                "101": 179
            },
            "costs": {
                "900001": 1620000,
                "902001": 81
            }
        },
        "161": {
            "index": 161,
            "level": 155,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18292,
                "224": 383,
                "223": 67971,
                "101": 180
            },
            "costs": {
                "900001": 1620000,
                "902001": 81
            }
        },
        "162": {
            "index": 162,
            "level": 156,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18410,
                "224": 385,
                "223": 68408,
                "101": 182
            },
            "costs": {
                "900001": 1640000,
                "902001": 82
            }
        },
        "163": {
            "index": 163,
            "level": 157,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18527,
                "224": 387,
                "223": 68846,
                "101": 183
            },
            "costs": {
                "900001": 1640000,
                "902001": 82
            }
        },
        "164": {
            "index": 164,
            "level": 158,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18645,
                "224": 390,
                "223": 69283,
                "101": 184
            },
            "costs": {
                "900001": 1660000,
                "902001": 83
            }
        },
        "165": {
            "index": 165,
            "level": 159,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18763,
                "224": 392,
                "223": 69721,
                "101": 185
            },
            "costs": {
                "900001": 1660000,
                "902001": 83
            }
        },
        "166": {
            "index": 166,
            "level": 160,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18881,
                "224": 395,
                "223": 70159,
                "101": 186
            },
            "costs": {
                "900001": 1680000,
                "902001": 84
            }
        },
        "167": {
            "index": 167,
            "level": 161,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 18998,
                "224": 397,
                "223": 70596,
                "101": 187
            },
            "costs": {
                "900001": 1680000,
                "902001": 84
            }
        },
        "168": {
            "index": 168,
            "level": 162,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19116,
                "224": 399,
                "223": 71034,
                "101": 188
            },
            "costs": {
                "900001": 1700000,
                "902001": 85
            }
        },
        "169": {
            "index": 169,
            "level": 163,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19234,
                "224": 402,
                "223": 71471,
                "101": 189
            },
            "costs": {
                "900001": 1700000,
                "902001": 85
            }
        },
        "170": {
            "index": 170,
            "level": 164,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19352,
                "224": 404,
                "223": 71909,
                "101": 190
            },
            "costs": {
                "900001": 1720000,
                "902001": 86
            }
        },
        "171": {
            "index": 171,
            "level": 165,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19469,
                "224": 407,
                "223": 72346,
                "101": 191
            },
            "costs": {
                "900001": 1720000,
                "902001": 86
            }
        },
        "172": {
            "index": 172,
            "level": 166,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19587,
                "224": 409,
                "223": 72784,
                "101": 192
            },
            "costs": {
                "900001": 1740000,
                "902001": 87
            }
        },
        "173": {
            "index": 173,
            "level": 167,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19705,
                "224": 411,
                "223": 73222,
                "101": 193
            },
            "costs": {
                "900001": 1740000,
                "902001": 87
            }
        },
        "174": {
            "index": 174,
            "level": 168,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19823,
                "224": 414,
                "223": 73659,
                "101": 194
            },
            "costs": {
                "900001": 1760000,
                "902001": 88
            }
        },
        "175": {
            "index": 175,
            "level": 169,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 19940,
                "224": 416,
                "223": 74097,
                "101": 195
            },
            "costs": {
                "900001": 1760000,
                "902001": 88
            }
        },
        "176": {
            "index": 176,
            "level": 170,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20058,
                "224": 418,
                "223": 74534,
                "101": 196
            },
            "costs": {
                "900001": 1780000,
                "902001": 89
            }
        },
        "177": {
            "index": 177,
            "level": 171,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20176,
                "224": 421,
                "223": 74972,
                "101": 197
            },
            "costs": {
                "900001": 1780000,
                "902001": 89
            }
        },
        "178": {
            "index": 178,
            "level": 172,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20294,
                "224": 423,
                "223": 75410,
                "101": 198
            },
            "costs": {
                "900001": 1800000,
                "902001": 90
            }
        },
        "179": {
            "index": 179,
            "level": 173,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20411,
                "224": 426,
                "223": 75847,
                "101": 199
            },
            "costs": {
                "900001": 1800000,
                "902001": 90
            }
        },
        "180": {
            "index": 180,
            "level": 174,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20529,
                "224": 428,
                "223": 76285,
                "101": 200
            },
            "costs": {
                "900001": 1820000,
                "902001": 91
            }
        },
        "181": {
            "index": 181,
            "level": 175,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20647,
                "224": 430,
                "223": 76722,
                "101": 201
            },
            "costs": {
                "900001": 1820000,
                "902001": 91
            }
        },
        "182": {
            "index": 182,
            "level": 176,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20765,
                "224": 433,
                "223": 77160,
                "101": 202
            },
            "costs": {
                "900001": 1840000,
                "902001": 92
            }
        },
        "183": {
            "index": 183,
            "level": 177,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 20882,
                "224": 435,
                "223": 77597,
                "101": 203
            },
            "costs": {
                "900001": 1840000,
                "902001": 92
            }
        },
        "184": {
            "index": 184,
            "level": 178,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 21000,
                "224": 438,
                "223": 78035,
                "101": 204
            },
            "costs": {
                "900001": 1860000,
                "902001": 93
            }
        },
        "185": {
            "index": 185,
            "level": 179,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 21118,
                "224": 440,
                "223": 78473,
                "101": 205
            },
            "costs": {
                "900001": 1860000,
                "902001": 93
            }
        },
        "186": {
            "index": 186,
            "level": 180,
            "stage": 6,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 21236,
                "224": 442,
                "223": 78910,
                "101": 206
            },
            "costs": {
                "902002": 120,
                "902001": 360
            }
        },
        "187": {
            "index": 187,
            "level": 180,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 27559,
                "224": 442,
                "223": 102408,
                "101": 206
            },
            "costs": {
                "900001": 1880000,
                "902001": 94
            }
        },
        "188": {
            "index": 188,
            "level": 181,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 27712,
                "224": 445,
                "223": 102977,
                "101": 207
            },
            "costs": {
                "900001": 1880000,
                "902001": 94
            }
        },
        "189": {
            "index": 189,
            "level": 182,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 27866,
                "224": 447,
                "223": 103546,
                "101": 208
            },
            "costs": {
                "900001": 1900000,
                "902001": 95
            }
        },
        "190": {
            "index": 190,
            "level": 183,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 28019,
                "224": 449,
                "223": 104115,
                "101": 209
            },
            "costs": {
                "900001": 1900000,
                "902001": 95
            }
        },
        "191": {
            "index": 191,
            "level": 184,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 28172,
                "224": 452,
                "223": 104684,
                "101": 210
            },
            "costs": {
                "900001": 1920000,
                "902001": 96
            }
        },
        "192": {
            "index": 192,
            "level": 185,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 28325,
                "224": 454,
                "223": 105253,
                "101": 212
            },
            "costs": {
                "900001": 1920000,
                "902001": 96
            }
        },
        "193": {
            "index": 193,
            "level": 186,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 28478,
                "224": 457,
                "223": 105821,
                "101": 213
            },
            "costs": {
                "900001": 1940000,
                "902001": 97
            }
        },
        "194": {
            "index": 194,
            "level": 187,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 28631,
                "224": 459,
                "223": 106390,
                "101": 214
            },
            "costs": {
                "900001": 1940000,
                "902001": 97
            }
        },
        "195": {
            "index": 195,
            "level": 188,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 28784,
                "224": 461,
                "223": 106959,
                "101": 215
            },
            "costs": {
                "900001": 1960000,
                "902001": 98
            }
        },
        "196": {
            "index": 196,
            "level": 189,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 28937,
                "224": 464,
                "223": 107528,
                "101": 216
            },
            "costs": {
                "900001": 1960000,
                "902001": 98
            }
        },
        "197": {
            "index": 197,
            "level": 190,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 29090,
                "224": 466,
                "223": 108097,
                "101": 217
            },
            "costs": {
                "900001": 1980000,
                "902001": 99
            }
        },
        "198": {
            "index": 198,
            "level": 191,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 29243,
                "224": 468,
                "223": 108666,
                "101": 218
            },
            "costs": {
                "900001": 1980000,
                "902001": 99
            }
        },
        "199": {
            "index": 199,
            "level": 192,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 29396,
                "224": 471,
                "223": 109235,
                "101": 219
            },
            "costs": {
                "900001": 2000000,
                "902001": 100
            }
        },
        "200": {
            "index": 200,
            "level": 193,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 29549,
                "224": 473,
                "223": 109803,
                "101": 220
            },
            "costs": {
                "900001": 2000000,
                "902001": 100
            }
        },
        "201": {
            "index": 201,
            "level": 194,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 29703,
                "224": 476,
                "223": 110372,
                "101": 221
            },
            "costs": {
                "900001": 2020000,
                "902001": 101
            }
        },
        "202": {
            "index": 202,
            "level": 195,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 29856,
                "224": 478,
                "223": 110941,
                "101": 222
            },
            "costs": {
                "900001": 2020000,
                "902001": 101
            }
        },
        "203": {
            "index": 203,
            "level": 196,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 30009,
                "224": 480,
                "223": 111510,
                "101": 223
            },
            "costs": {
                "900001": 2040000,
                "902001": 102
            }
        },
        "204": {
            "index": 204,
            "level": 197,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 30162,
                "224": 483,
                "223": 112079,
                "101": 224
            },
            "costs": {
                "900001": 2040000,
                "902001": 102
            }
        },
        "205": {
            "index": 205,
            "level": 198,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 30315,
                "224": 485,
                "223": 112648,
                "101": 225
            },
            "costs": {
                "900001": 2060000,
                "902001": 103
            }
        },
        "206": {
            "index": 206,
            "level": 199,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 30468,
                "224": 488,
                "223": 113217,
                "101": 226
            },
            "costs": {
                "900001": 2060000,
                "902001": 103
            }
        },
        "207": {
            "index": 207,
            "level": 200,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 30621,
                "224": 490,
                "223": 113785,
                "101": 227
            },
            "costs": {
                "900001": 2080000,
                "902001": 104
            }
        },
        "208": {
            "index": 208,
            "level": 201,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 30774,
                "224": 492,
                "223": 114354,
                "101": 228
            },
            "costs": {
                "900001": 2080000,
                "902001": 104
            }
        },
        "209": {
            "index": 209,
            "level": 202,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 30927,
                "224": 495,
                "223": 114923,
                "101": 229
            },
            "costs": {
                "900001": 2100000,
                "902001": 105
            }
        },
        "210": {
            "index": 210,
            "level": 203,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 31080,
                "224": 497,
                "223": 115492,
                "101": 230
            },
            "costs": {
                "900001": 2100000,
                "902001": 105
            }
        },
        "211": {
            "index": 211,
            "level": 204,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 31233,
                "224": 499,
                "223": 116061,
                "101": 231
            },
            "costs": {
                "900001": 2120000,
                "902001": 106
            }
        },
        "212": {
            "index": 212,
            "level": 205,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 31386,
                "224": 502,
                "223": 116630,
                "101": 232
            },
            "costs": {
                "900001": 2120000,
                "902001": 106
            }
        },
        "213": {
            "index": 213,
            "level": 206,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 31540,
                "224": 504,
                "223": 117199,
                "101": 233
            },
            "costs": {
                "900001": 2140000,
                "902001": 107
            }
        },
        "214": {
            "index": 214,
            "level": 207,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 31693,
                "224": 507,
                "223": 117767,
                "101": 234
            },
            "costs": {
                "900001": 2140000,
                "902001": 107
            }
        },
        "215": {
            "index": 215,
            "level": 208,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 31846,
                "224": 509,
                "223": 118336,
                "101": 235
            },
            "costs": {
                "900001": 2160000,
                "902001": 108
            }
        },
        "216": {
            "index": 216,
            "level": 209,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 31999,
                "224": 511,
                "223": 118905,
                "101": 236
            },
            "costs": {
                "900001": 2160000,
                "902001": 108
            }
        },
        "217": {
            "index": 217,
            "level": 210,
            "stage": 7,
            "relicUnlock": 4,
            "nameKey": 74573,
            "ability": {
                "220": 32152,
                "224": 514,
                "223": 119474,
                "101": 237
            },
            "costs": {}
        }
    },
    "relics": {
        "2011001": {
            "id": 2011001,
            "kind": 1,
            "star": 1,
            "rare": 1,
            "next": 2012001,
            "skill": 400010001,
            "iconId": 2011001,
            "featureKey": 74577,
            "ability": {
                "220": 2655,
                "224": 55,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011001": 1,
                "902001": 10
            },
            "sell": 70
        },
        "2011002": {
            "id": 2011002,
            "kind": 2,
            "star": 1,
            "rare": 1,
            "next": 2012002,
            "skill": 400020001,
            "iconId": 2011002,
            "featureKey": 74578,
            "ability": {
                "220": 2655,
                "224": 55,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011002": 1,
                "902001": 10
            },
            "sell": 70
        },
        "2011003": {
            "id": 2011003,
            "kind": 3,
            "star": 1,
            "rare": 1,
            "next": 2012003,
            "skill": 400030001,
            "iconId": 2011003,
            "featureKey": 74579,
            "ability": {
                "220": 2655,
                "224": 55,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011003": 1,
                "902001": 10
            },
            "sell": 70
        },
        "2011004": {
            "id": 2011004,
            "kind": 4,
            "star": 1,
            "rare": 1,
            "next": 2012004,
            "skill": 400040001,
            "iconId": 2011004,
            "featureKey": 74580,
            "ability": {
                "220": 2655,
                "224": 55,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011004": 1,
                "902001": 10
            },
            "sell": 70
        },
        "2011005": {
            "id": 2011005,
            "kind": 5,
            "star": 1,
            "rare": 1,
            "next": 2012005,
            "skill": 400050001,
            "iconId": 2011005,
            "featureKey": 74581,
            "ability": {
                "220": 2655,
                "224": 55,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011005": 1,
                "902001": 10
            },
            "sell": 70
        },
        "2011006": {
            "id": 2011006,
            "kind": 6,
            "star": 1,
            "rare": 1,
            "next": 2012006,
            "skill": 400060001,
            "iconId": 2011006,
            "featureKey": 74582,
            "ability": {
                "220": 2655,
                "224": 55,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011006": 1,
                "902001": 10
            },
            "sell": 70
        },
        "2011007": {
            "id": 2011007,
            "kind": 7,
            "star": 1,
            "rare": 2,
            "next": 2012007,
            "skill": 400070001,
            "iconId": 2011007,
            "featureKey": 74583,
            "ability": {
                "220": 1859,
                "224": 39,
                "223": 6905,
                "101": 18
            },
            "costs": {
                "2011007": 1,
                "902001": 10
            },
            "sell": 25
        },
        "2011008": {
            "id": 2011008,
            "kind": 8,
            "star": 1,
            "rare": 2,
            "next": 2012008,
            "skill": 400080001,
            "iconId": 2011008,
            "featureKey": 74584,
            "ability": {
                "220": 1859,
                "224": 39,
                "223": 6905,
                "101": 18
            },
            "costs": {
                "2011008": 1,
                "902001": 10
            },
            "sell": 25
        },
        "2011009": {
            "id": 2011009,
            "kind": 9,
            "star": 1,
            "rare": 2,
            "next": 2012009,
            "skill": 400090001,
            "iconId": 2011009,
            "featureKey": 74585,
            "ability": {
                "220": 1859,
                "224": 39,
                "223": 6905,
                "101": 18
            },
            "costs": {
                "2011009": 1,
                "902001": 10
            },
            "sell": 25
        },
        "2011010": {
            "id": 2011010,
            "kind": 10,
            "star": 1,
            "rare": 2,
            "next": 2012010,
            "skill": 400100001,
            "iconId": 2011010,
            "featureKey": 74586,
            "ability": {
                "220": 1859,
                "224": 39,
                "223": 6905,
                "101": 18
            },
            "costs": {
                "2011010": 1,
                "902001": 10
            },
            "sell": 25
        },
        "2011011": {
            "id": 2011011,
            "kind": 11,
            "star": 1,
            "rare": 3,
            "next": 2012011,
            "skill": 400110001,
            "iconId": 2011011,
            "featureKey": 74587,
            "ability": {
                "220": 1328,
                "224": 28,
                "223": 4932,
                "101": 13
            },
            "costs": {
                "2011011": 1,
                "902001": 10
            },
            "sell": 15
        },
        "2011012": {
            "id": 2011012,
            "kind": 12,
            "star": 1,
            "rare": 3,
            "next": 2012012,
            "skill": 400120001,
            "iconId": 2011012,
            "featureKey": 74588,
            "ability": {
                "220": 1328,
                "224": 28,
                "223": 4932,
                "101": 13
            },
            "costs": {
                "2011012": 1,
                "902001": 10
            },
            "sell": 15
        },
        "2011013": {
            "id": 2011013,
            "kind": 13,
            "star": 1,
            "rare": 3,
            "next": 2012013,
            "skill": 400130001,
            "iconId": 2011013,
            "featureKey": 74589,
            "ability": {
                "220": 1328,
                "224": 28,
                "223": 4932,
                "101": 13
            },
            "costs": {
                "2011013": 1,
                "902001": 10
            },
            "sell": 15
        },
        "2011014": {
            "id": 2011014,
            "kind": 14,
            "star": 1,
            "rare": 3,
            "next": 2012014,
            "skill": 400140001,
            "iconId": 2011014,
            "featureKey": 74590,
            "ability": {
                "220": 1328,
                "224": 28,
                "223": 4932,
                "101": 13
            },
            "costs": {
                "2011014": 1,
                "902001": 10
            },
            "sell": 15
        },
        "2011015": {
            "id": 2011015,
            "kind": 15,
            "star": 1,
            "rare": 3,
            "next": 2012015,
            "skill": 400150001,
            "iconId": 2011015,
            "featureKey": 74591,
            "ability": {
                "220": 1328,
                "224": 28,
                "223": 4932,
                "101": 13
            },
            "costs": {
                "2011015": 1,
                "902001": 10
            },
            "sell": 15
        },
        "2012001": {
            "id": 2012001,
            "kind": 1,
            "star": 2,
            "rare": 1,
            "next": 2013001,
            "skill": 400010001,
            "iconId": 2011001,
            "featureKey": 74577,
            "ability": {
                "220": 5309,
                "224": 111,
                "223": 19728,
                "101": 52
            },
            "costs": {
                "2011001": 2,
                "902001": 38
            },
            "sell": 150
        },
        "2012002": {
            "id": 2012002,
            "kind": 2,
            "star": 2,
            "rare": 1,
            "next": 2013002,
            "skill": 400020001,
            "iconId": 2011002,
            "featureKey": 74578,
            "ability": {
                "220": 5309,
                "224": 111,
                "223": 19728,
                "101": 52
            },
            "costs": {
                "2011002": 2,
                "902001": 38
            },
            "sell": 150
        },
        "2012003": {
            "id": 2012003,
            "kind": 3,
            "star": 2,
            "rare": 1,
            "next": 2013003,
            "skill": 400030001,
            "iconId": 2011003,
            "featureKey": 74579,
            "ability": {
                "220": 5309,
                "224": 111,
                "223": 19728,
                "101": 52
            },
            "costs": {
                "2011003": 2,
                "902001": 38
            },
            "sell": 150
        },
        "2012004": {
            "id": 2012004,
            "kind": 4,
            "star": 2,
            "rare": 1,
            "next": 2013004,
            "skill": 400040001,
            "iconId": 2011004,
            "featureKey": 74580,
            "ability": {
                "220": 5309,
                "224": 111,
                "223": 19728,
                "101": 52
            },
            "costs": {
                "2011004": 2,
                "902001": 38
            },
            "sell": 150
        },
        "2012005": {
            "id": 2012005,
            "kind": 5,
            "star": 2,
            "rare": 1,
            "next": 2013005,
            "skill": 400050001,
            "iconId": 2011005,
            "featureKey": 74581,
            "ability": {
                "220": 5309,
                "224": 111,
                "223": 19728,
                "101": 52
            },
            "costs": {
                "2011005": 2,
                "902001": 38
            },
            "sell": 150
        },
        "2012006": {
            "id": 2012006,
            "kind": 6,
            "star": 2,
            "rare": 1,
            "next": 2013006,
            "skill": 400060001,
            "iconId": 2011006,
            "featureKey": 74582,
            "ability": {
                "220": 5309,
                "224": 111,
                "223": 19728,
                "101": 52
            },
            "costs": {
                "2011006": 2,
                "902001": 38
            },
            "sell": 150
        },
        "2012007": {
            "id": 2012007,
            "kind": 7,
            "star": 2,
            "rare": 2,
            "next": 2013007,
            "skill": 400070001,
            "iconId": 2011007,
            "featureKey": 74583,
            "ability": {
                "220": 3716,
                "224": 78,
                "223": 13810,
                "101": 36
            },
            "costs": {
                "2011007": 2,
                "902001": 38
            },
            "sell": 55
        },
        "2012008": {
            "id": 2012008,
            "kind": 8,
            "star": 2,
            "rare": 2,
            "next": 2013008,
            "skill": 400080001,
            "iconId": 2011008,
            "featureKey": 74584,
            "ability": {
                "220": 3716,
                "224": 78,
                "223": 13810,
                "101": 36
            },
            "costs": {
                "2011008": 2,
                "902001": 38
            },
            "sell": 55
        },
        "2012009": {
            "id": 2012009,
            "kind": 9,
            "star": 2,
            "rare": 2,
            "next": 2013009,
            "skill": 400090001,
            "iconId": 2011009,
            "featureKey": 74585,
            "ability": {
                "220": 3716,
                "224": 78,
                "223": 13810,
                "101": 36
            },
            "costs": {
                "2011009": 2,
                "902001": 38
            },
            "sell": 55
        },
        "2012010": {
            "id": 2012010,
            "kind": 10,
            "star": 2,
            "rare": 2,
            "next": 2013010,
            "skill": 400100001,
            "iconId": 2011010,
            "featureKey": 74586,
            "ability": {
                "220": 3716,
                "224": 78,
                "223": 13810,
                "101": 36
            },
            "costs": {
                "2011010": 2,
                "902001": 38
            },
            "sell": 55
        },
        "2012011": {
            "id": 2012011,
            "kind": 11,
            "star": 2,
            "rare": 3,
            "next": 2013011,
            "skill": 400110001,
            "iconId": 2011011,
            "featureKey": 74587,
            "ability": {
                "220": 2655,
                "224": 56,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011011": 2,
                "902001": 38
            },
            "sell": 30
        },
        "2012012": {
            "id": 2012012,
            "kind": 12,
            "star": 2,
            "rare": 3,
            "next": 2013012,
            "skill": 400120001,
            "iconId": 2011012,
            "featureKey": 74588,
            "ability": {
                "220": 2655,
                "224": 56,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011012": 2,
                "902001": 38
            },
            "sell": 30
        },
        "2012013": {
            "id": 2012013,
            "kind": 13,
            "star": 2,
            "rare": 3,
            "next": 2013013,
            "skill": 400130001,
            "iconId": 2011013,
            "featureKey": 74589,
            "ability": {
                "220": 2655,
                "224": 56,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011013": 2,
                "902001": 38
            },
            "sell": 30
        },
        "2012014": {
            "id": 2012014,
            "kind": 14,
            "star": 2,
            "rare": 3,
            "next": 2013014,
            "skill": 400140001,
            "iconId": 2011014,
            "featureKey": 74590,
            "ability": {
                "220": 2655,
                "224": 56,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011014": 2,
                "902001": 38
            },
            "sell": 30
        },
        "2012015": {
            "id": 2012015,
            "kind": 15,
            "star": 2,
            "rare": 3,
            "next": 2013015,
            "skill": 400150001,
            "iconId": 2011015,
            "featureKey": 74591,
            "ability": {
                "220": 2655,
                "224": 56,
                "223": 9864,
                "101": 26
            },
            "costs": {
                "2011015": 2,
                "902001": 38
            },
            "sell": 30
        },
        "2013001": {
            "id": 2013001,
            "kind": 1,
            "star": 3,
            "rare": 1,
            "next": 2014001,
            "skill": 400010001,
            "iconId": 2011001,
            "featureKey": 74577,
            "ability": {
                "220": 9556,
                "224": 199,
                "223": 35510,
                "101": 93
            },
            "costs": {
                "2011001": 3,
                "902001": 115
            },
            "sell": 300
        },
        "2013002": {
            "id": 2013002,
            "kind": 2,
            "star": 3,
            "rare": 1,
            "next": 2014002,
            "skill": 400020001,
            "iconId": 2011002,
            "featureKey": 74578,
            "ability": {
                "220": 9556,
                "224": 199,
                "223": 35510,
                "101": 93
            },
            "costs": {
                "2011002": 3,
                "902001": 115
            },
            "sell": 300
        },
        "2013003": {
            "id": 2013003,
            "kind": 3,
            "star": 3,
            "rare": 1,
            "next": 2014003,
            "skill": 400030001,
            "iconId": 2011003,
            "featureKey": 74579,
            "ability": {
                "220": 9556,
                "224": 199,
                "223": 35510,
                "101": 93
            },
            "costs": {
                "2011003": 3,
                "902001": 115
            },
            "sell": 300
        },
        "2013004": {
            "id": 2013004,
            "kind": 4,
            "star": 3,
            "rare": 1,
            "next": 2014004,
            "skill": 400040001,
            "iconId": 2011004,
            "featureKey": 74580,
            "ability": {
                "220": 9556,
                "224": 199,
                "223": 35510,
                "101": 93
            },
            "costs": {
                "2011004": 3,
                "902001": 115
            },
            "sell": 300
        },
        "2013005": {
            "id": 2013005,
            "kind": 5,
            "star": 3,
            "rare": 1,
            "next": 2014005,
            "skill": 400050001,
            "iconId": 2011005,
            "featureKey": 74581,
            "ability": {
                "220": 9556,
                "224": 199,
                "223": 35510,
                "101": 93
            },
            "costs": {
                "2011005": 3,
                "902001": 115
            },
            "sell": 300
        },
        "2013006": {
            "id": 2013006,
            "kind": 6,
            "star": 3,
            "rare": 1,
            "next": 2014006,
            "skill": 400060001,
            "iconId": 2011006,
            "featureKey": 74582,
            "ability": {
                "220": 9556,
                "224": 199,
                "223": 35510,
                "101": 93
            },
            "costs": {
                "2011006": 3,
                "902001": 115
            },
            "sell": 300
        },
        "2013007": {
            "id": 2013007,
            "kind": 7,
            "star": 3,
            "rare": 2,
            "next": 2014007,
            "skill": 400070001,
            "iconId": 2011007,
            "featureKey": 74583,
            "ability": {
                "220": 6689,
                "224": 139,
                "223": 24857,
                "101": 65
            },
            "costs": {
                "2011007": 3,
                "902001": 115
            },
            "sell": 125
        },
        "2013008": {
            "id": 2013008,
            "kind": 8,
            "star": 3,
            "rare": 2,
            "next": 2014008,
            "skill": 400080001,
            "iconId": 2011008,
            "featureKey": 74584,
            "ability": {
                "220": 6689,
                "224": 139,
                "223": 24857,
                "101": 65
            },
            "costs": {
                "2011008": 3,
                "902001": 115
            },
            "sell": 125
        },
        "2013009": {
            "id": 2013009,
            "kind": 9,
            "star": 3,
            "rare": 2,
            "next": 2014009,
            "skill": 400090001,
            "iconId": 2011009,
            "featureKey": 74585,
            "ability": {
                "220": 6689,
                "224": 139,
                "223": 24857,
                "101": 65
            },
            "costs": {
                "2011009": 3,
                "902001": 115
            },
            "sell": 125
        },
        "2013010": {
            "id": 2013010,
            "kind": 10,
            "star": 3,
            "rare": 2,
            "next": 2014010,
            "skill": 400100001,
            "iconId": 2011010,
            "featureKey": 74586,
            "ability": {
                "220": 6689,
                "224": 139,
                "223": 24857,
                "101": 65
            },
            "costs": {
                "2011010": 3,
                "902001": 115
            },
            "sell": 125
        },
        "2013011": {
            "id": 2013011,
            "kind": 11,
            "star": 3,
            "rare": 3,
            "next": 2014011,
            "skill": 400110001,
            "iconId": 2011011,
            "featureKey": 74587,
            "ability": {
                "220": 4778,
                "224": 100,
                "223": 17755,
                "101": 47
            },
            "costs": {
                "2011011": 3,
                "902001": 115
            },
            "sell": 72
        },
        "2013012": {
            "id": 2013012,
            "kind": 12,
            "star": 3,
            "rare": 3,
            "next": 2014012,
            "skill": 400120001,
            "iconId": 2011012,
            "featureKey": 74588,
            "ability": {
                "220": 4778,
                "224": 100,
                "223": 17755,
                "101": 47
            },
            "costs": {
                "2011012": 3,
                "902001": 115
            },
            "sell": 72
        },
        "2013013": {
            "id": 2013013,
            "kind": 13,
            "star": 3,
            "rare": 3,
            "next": 2014013,
            "skill": 400130001,
            "iconId": 2011013,
            "featureKey": 74589,
            "ability": {
                "220": 4778,
                "224": 100,
                "223": 17755,
                "101": 47
            },
            "costs": {
                "2011013": 3,
                "902001": 115
            },
            "sell": 72
        },
        "2013014": {
            "id": 2013014,
            "kind": 14,
            "star": 3,
            "rare": 3,
            "next": 2014014,
            "skill": 400140001,
            "iconId": 2011014,
            "featureKey": 74590,
            "ability": {
                "220": 4778,
                "224": 100,
                "223": 17755,
                "101": 47
            },
            "costs": {
                "2011014": 3,
                "902001": 115
            },
            "sell": 72
        },
        "2013015": {
            "id": 2013015,
            "kind": 15,
            "star": 3,
            "rare": 3,
            "next": 2014015,
            "skill": 400150001,
            "iconId": 2011015,
            "featureKey": 74591,
            "ability": {
                "220": 4778,
                "224": 100,
                "223": 17755,
                "101": 47
            },
            "costs": {
                "2011015": 3,
                "902001": 115
            },
            "sell": 72
        },
        "2014001": {
            "id": 2014001,
            "kind": 1,
            "star": 4,
            "rare": 1,
            "next": 2015001,
            "skill": 400010001,
            "iconId": 2011001,
            "featureKey": 74577,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {
                "2011001": 4,
                "902001": 355
            },
            "sell": 580
        },
        "2014002": {
            "id": 2014002,
            "kind": 2,
            "star": 4,
            "rare": 1,
            "next": 2015002,
            "skill": 400020001,
            "iconId": 2011002,
            "featureKey": 74578,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {
                "2011002": 4,
                "902001": 355
            },
            "sell": 580
        },
        "2014003": {
            "id": 2014003,
            "kind": 3,
            "star": 4,
            "rare": 1,
            "next": 2015003,
            "skill": 400030001,
            "iconId": 2011003,
            "featureKey": 74579,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {
                "2011003": 4,
                "902001": 355
            },
            "sell": 580
        },
        "2014004": {
            "id": 2014004,
            "kind": 4,
            "star": 4,
            "rare": 1,
            "next": 2015004,
            "skill": 400040001,
            "iconId": 2011004,
            "featureKey": 74580,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {
                "2011004": 4,
                "902001": 355
            },
            "sell": 580
        },
        "2014005": {
            "id": 2014005,
            "kind": 5,
            "star": 4,
            "rare": 1,
            "next": 2015005,
            "skill": 400050001,
            "iconId": 2011005,
            "featureKey": 74581,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {
                "2011005": 4,
                "902001": 355
            },
            "sell": 580
        },
        "2014006": {
            "id": 2014006,
            "kind": 6,
            "star": 4,
            "rare": 1,
            "next": 2015006,
            "skill": 400060001,
            "iconId": 2011006,
            "featureKey": 74582,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {
                "2011006": 4,
                "902001": 355
            },
            "sell": 580
        },
        "2014007": {
            "id": 2014007,
            "kind": 7,
            "star": 4,
            "rare": 2,
            "next": 2015007,
            "skill": 400070001,
            "iconId": 2011007,
            "featureKey": 74583,
            "ability": {
                "220": 10406,
                "224": 216,
                "223": 38666,
                "101": 101
            },
            "costs": {
                "2011007": 4,
                "902001": 355
            },
            "sell": 260
        },
        "2014008": {
            "id": 2014008,
            "kind": 8,
            "star": 4,
            "rare": 2,
            "next": 2015008,
            "skill": 400080001,
            "iconId": 2011008,
            "featureKey": 74584,
            "ability": {
                "220": 10406,
                "224": 216,
                "223": 38666,
                "101": 101
            },
            "costs": {
                "2011008": 4,
                "902001": 355
            },
            "sell": 260
        },
        "2014009": {
            "id": 2014009,
            "kind": 9,
            "star": 4,
            "rare": 2,
            "next": 2015009,
            "skill": 400090001,
            "iconId": 2011009,
            "featureKey": 74585,
            "ability": {
                "220": 10406,
                "224": 216,
                "223": 38666,
                "101": 101
            },
            "costs": {
                "2011009": 4,
                "902001": 355
            },
            "sell": 260
        },
        "2014010": {
            "id": 2014010,
            "kind": 10,
            "star": 4,
            "rare": 2,
            "next": 2015010,
            "skill": 400100001,
            "iconId": 2011010,
            "featureKey": 74586,
            "ability": {
                "220": 10406,
                "224": 216,
                "223": 38666,
                "101": 101
            },
            "costs": {
                "2011010": 4,
                "902001": 355
            },
            "sell": 260
        },
        "2014011": {
            "id": 2014011,
            "kind": 11,
            "star": 4,
            "rare": 3,
            "next": 2015011,
            "skill": 400110001,
            "iconId": 2011011,
            "featureKey": 74587,
            "ability": {
                "220": 7433,
                "224": 155,
                "223": 27619,
                "101": 72
            },
            "costs": {
                "2011011": 4,
                "902001": 355
            },
            "sell": 156
        },
        "2014012": {
            "id": 2014012,
            "kind": 12,
            "star": 4,
            "rare": 3,
            "next": 2015012,
            "skill": 400120001,
            "iconId": 2011012,
            "featureKey": 74588,
            "ability": {
                "220": 7433,
                "224": 155,
                "223": 27619,
                "101": 72
            },
            "costs": {
                "2011012": 4,
                "902001": 355
            },
            "sell": 156
        },
        "2014013": {
            "id": 2014013,
            "kind": 13,
            "star": 4,
            "rare": 3,
            "next": 2015013,
            "skill": 400130001,
            "iconId": 2011013,
            "featureKey": 74589,
            "ability": {
                "220": 7433,
                "224": 155,
                "223": 27619,
                "101": 72
            },
            "costs": {
                "2011013": 4,
                "902001": 355
            },
            "sell": 156
        },
        "2014014": {
            "id": 2014014,
            "kind": 14,
            "star": 4,
            "rare": 3,
            "next": 2015014,
            "skill": 400140001,
            "iconId": 2011014,
            "featureKey": 74590,
            "ability": {
                "220": 7433,
                "224": 155,
                "223": 27619,
                "101": 72
            },
            "costs": {
                "2011014": 4,
                "902001": 355
            },
            "sell": 156
        },
        "2014015": {
            "id": 2014015,
            "kind": 15,
            "star": 4,
            "rare": 3,
            "next": 2015015,
            "skill": 400150001,
            "iconId": 2011015,
            "featureKey": 74591,
            "ability": {
                "220": 7433,
                "224": 155,
                "223": 27619,
                "101": 72
            },
            "costs": {
                "2011015": 4,
                "902001": 355
            },
            "sell": 156
        },
        "2015001": {
            "id": 2015001,
            "kind": 1,
            "star": 5,
            "rare": 1,
            "next": 0,
            "skill": 400010001,
            "iconId": 2011001,
            "featureKey": 74577,
            "ability": {
                "220": 21236,
                "224": 442,
                "223": 78910,
                "101": 206
            },
            "costs": {},
            "sell": 1080
        },
        "2015002": {
            "id": 2015002,
            "kind": 2,
            "star": 5,
            "rare": 1,
            "next": 0,
            "skill": 400020001,
            "iconId": 2011002,
            "featureKey": 74578,
            "ability": {
                "220": 21236,
                "224": 442,
                "223": 78910,
                "101": 206
            },
            "costs": {},
            "sell": 1080
        },
        "2015003": {
            "id": 2015003,
            "kind": 3,
            "star": 5,
            "rare": 1,
            "next": 0,
            "skill": 400030001,
            "iconId": 2011003,
            "featureKey": 74579,
            "ability": {
                "220": 21236,
                "224": 442,
                "223": 78910,
                "101": 206
            },
            "costs": {},
            "sell": 1080
        },
        "2015004": {
            "id": 2015004,
            "kind": 4,
            "star": 5,
            "rare": 1,
            "next": 0,
            "skill": 400040001,
            "iconId": 2011004,
            "featureKey": 74580,
            "ability": {
                "220": 21236,
                "224": 442,
                "223": 78910,
                "101": 206
            },
            "costs": {},
            "sell": 1080
        },
        "2015005": {
            "id": 2015005,
            "kind": 5,
            "star": 5,
            "rare": 1,
            "next": 0,
            "skill": 400050001,
            "iconId": 2011005,
            "featureKey": 74581,
            "ability": {
                "220": 21236,
                "224": 442,
                "223": 78910,
                "101": 206
            },
            "costs": {},
            "sell": 1080
        },
        "2015006": {
            "id": 2015006,
            "kind": 6,
            "star": 5,
            "rare": 1,
            "next": 0,
            "skill": 400060001,
            "iconId": 2011006,
            "featureKey": 74582,
            "ability": {
                "220": 21236,
                "224": 442,
                "223": 78910,
                "101": 206
            },
            "costs": {},
            "sell": 1080
        },
        "2015007": {
            "id": 2015007,
            "kind": 7,
            "star": 5,
            "rare": 2,
            "next": 0,
            "skill": 400070001,
            "iconId": 2011007,
            "featureKey": 74583,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {},
            "sell": 640
        },
        "2015008": {
            "id": 2015008,
            "kind": 8,
            "star": 5,
            "rare": 2,
            "next": 0,
            "skill": 400080001,
            "iconId": 2011008,
            "featureKey": 74584,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {},
            "sell": 640
        },
        "2015009": {
            "id": 2015009,
            "kind": 9,
            "star": 5,
            "rare": 2,
            "next": 0,
            "skill": 400090001,
            "iconId": 2011009,
            "featureKey": 74585,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {},
            "sell": 640
        },
        "2015010": {
            "id": 2015010,
            "kind": 10,
            "star": 5,
            "rare": 2,
            "next": 0,
            "skill": 400100001,
            "iconId": 2011010,
            "featureKey": 74586,
            "ability": {
                "220": 14865,
                "224": 309,
                "223": 55237,
                "101": 144
            },
            "costs": {},
            "sell": 640
        },
        "2015011": {
            "id": 2015011,
            "kind": 11,
            "star": 5,
            "rare": 3,
            "next": 0,
            "skill": 400110001,
            "iconId": 2011011,
            "featureKey": 74587,
            "ability": {
                "220": 10618,
                "224": 221,
                "223": 39455,
                "101": 103
            },
            "costs": {},
            "sell": 300
        },
        "2015012": {
            "id": 2015012,
            "kind": 12,
            "star": 5,
            "rare": 3,
            "next": 0,
            "skill": 400120001,
            "iconId": 2011012,
            "featureKey": 74588,
            "ability": {
                "220": 10618,
                "224": 221,
                "223": 39455,
                "101": 103
            },
            "costs": {},
            "sell": 300
        },
        "2015013": {
            "id": 2015013,
            "kind": 13,
            "star": 5,
            "rare": 3,
            "next": 0,
            "skill": 400130001,
            "iconId": 2011013,
            "featureKey": 74589,
            "ability": {
                "220": 10618,
                "224": 221,
                "223": 39455,
                "101": 103
            },
            "costs": {},
            "sell": 300
        },
        "2015014": {
            "id": 2015014,
            "kind": 14,
            "star": 5,
            "rare": 3,
            "next": 0,
            "skill": 400140001,
            "iconId": 2011014,
            "featureKey": 74590,
            "ability": {
                "220": 10618,
                "224": 221,
                "223": 39455,
                "101": 103
            },
            "costs": {},
            "sell": 300
        },
        "2015015": {
            "id": 2015015,
            "kind": 15,
            "star": 5,
            "rare": 3,
            "next": 0,
            "skill": 400150001,
            "iconId": 2011015,
            "featureKey": 74591,
            "ability": {
                "220": 10618,
                "224": 221,
                "223": 39455,
                "101": 103
            },
            "costs": {},
            "sell": 300
        }
    },
    "rooms": {
        "1": {
            "level": 1,
            "speed": 10,
            "heroes": 1,
            "recharge": 0
        },
        "2": {
            "level": 2,
            "speed": 12,
            "heroes": 2,
            "recharge": 499
        },
        "3": {
            "level": 3,
            "speed": 14,
            "heroes": 3,
            "recharge": 3000
        },
        "4": {
            "level": 4,
            "speed": 16,
            "heroes": 4,
            "recharge": 15000
        },
        "5": {
            "level": 5,
            "speed": 18,
            "heroes": 5,
            "recharge": 30000
        },
        "6": {
            "level": 6,
            "speed": 20,
            "heroes": 0,
            "recharge": 0
        }
    },
    "remains": {
        "902021": {
            "itemId": 902021,
            "type": 1,
            "tier": 1,
            "points": 1600000,
            "price": 0
        },
        "902022": {
            "itemId": 902022,
            "type": 1,
            "tier": 2,
            "points": 2000000,
            "price": 0
        },
        "902023": {
            "itemId": 902023,
            "type": 1,
            "tier": 3,
            "points": 2400000,
            "price": 0
        },
        "902011": {
            "itemId": 902011,
            "type": 2,
            "tier": 1,
            "points": 240000,
            "price": 20
        },
        "902012": {
            "itemId": 902012,
            "type": 2,
            "tier": 2,
            "points": 1200000,
            "price": 100
        },
        "902013": {
            "itemId": 902013,
            "type": 2,
            "tier": 3,
            "points": 2400000,
            "price": 200
        }
    },
    "chances": {
        "1": [
            {
                "group": 1101,
                "weight": 100,
                "min": 50,
                "max": 130
            },
            {
                "group": 1102,
                "weight": 900,
                "min": 0,
                "max": 0
            },
            {
                "group": 1103,
                "weight": 9000,
                "min": 0,
                "max": 0
            }
        ],
        "2": [
            {
                "group": 1101,
                "weight": 300,
                "min": 17,
                "max": 40
            },
            {
                "group": 1102,
                "weight": 3000,
                "min": 0,
                "max": 0
            },
            {
                "group": 1103,
                "weight": 6700,
                "min": 0,
                "max": 0
            }
        ],
        "3": [
            {
                "group": 1101,
                "weight": 800,
                "min": 3,
                "max": 10
            },
            {
                "group": 1102,
                "weight": 9200,
                "min": 0,
                "max": 0
            }
        ]
    },
    "rewards": {
        "1101": [
            {
                "itemId": 2011001,
                "weight": 1000
            },
            {
                "itemId": 2011002,
                "weight": 1000
            },
            {
                "itemId": 2011003,
                "weight": 1000
            },
            {
                "itemId": 2011004,
                "weight": 1000
            },
            {
                "itemId": 2011005,
                "weight": 1000
            },
            {
                "itemId": 2011006,
                "weight": 1000
            }
        ],
        "1102": [
            {
                "itemId": 2011007,
                "weight": 1000
            },
            {
                "itemId": 2011008,
                "weight": 1000
            },
            {
                "itemId": 2011009,
                "weight": 1000
            },
            {
                "itemId": 2011010,
                "weight": 1000
            }
        ],
        "1103": [
            {
                "itemId": 2011011,
                "weight": 1000
            },
            {
                "itemId": 2011012,
                "weight": 1000
            },
            {
                "itemId": 2011013,
                "weight": 1000
            },
            {
                "itemId": 2011014,
                "weight": 1000
            },
            {
                "itemId": 2011015,
                "weight": 1000
            }
        ]
    },
    "shop": {
        "itemId": 902021,
        "price": 1800000,
        "limit": 12
    }
};
