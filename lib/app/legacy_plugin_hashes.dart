// Official 1.0.1 / 1.0.2 / 1.0.4, the local five-stage build (f627082) and the upstream user API adapter.
// The local 1.0.4 relationship build (207de62) predates scoped memory.
// The first local scoped memory build (5fedc64) predates purpose-based routing.
// The local purpose-based routing build (4175fd0) predates event recall.
// Also recognize official 1.0.5 / 1.0.6 and the local event recall build (2eb515f).
// SHA-256 of their UTF-8 source with LF line endings.
const legacyPluginHashes = <String, Set<String>>{
  'node_modules/@ondra/cordis-plugin-ondra-asr/lib/cloud.js': {
    '26a981119b8358067e2e12df62942b585aa0534ff522dbf5496f25d1e1e24676',
    '985d2131b22ca266ffe207a12f120bf0cccc174cd6d59daf21edd294b1b9116a',
  },
  'node_modules/@ondra/cordis-plugin-ondra-asr/lib/index.js': {
    '4686c4ccad59c45fed27c2e48529ce00c1b87acf74ec2f34b32b113133c233e2',
  },
  'node_modules/@ondra/cordis-plugin-ondra-asr/lib/service.js': {
    'b2dfa31bc9f88f3e4cc01d9acee93bfeeed17834c7cffbd08e9d35fff59c02a0',
    'bb4a4935402f29d8ffe52d7c1dc1cf931fbe1611d48d2a27c33433d2f75b168e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-asr/lib/transport.js': {
    'f3bd32a934a3de57d41e92c7bcbafacf57f0a67dee28de3a88fa5aa20baa5c7c',
  },
  'node_modules/@ondra/cordis-plugin-ondra-boot-settle/lib/index.js': {
    '21fcf96512c9d35dde523e9b613818bef69f440bde0839d42e27d375557ee0a0',
    'd08c556d7b25479973d2667f02e269d7d30c166d6f92fde2e29d316df9de500d',
  },
  'node_modules/@ondra/cordis-plugin-ondra-bot-core/lib/event.js': {
    '8fbddabcc6de28c6f6849d6b582a60399edd38fceddf6fb450ea1befb8eb3410',
  },
  'node_modules/@ondra/cordis-plugin-ondra-bot-core/lib/service.js': {
    '6d298c40b09a982ce9127123bc8f858252a1ddad34b9e1a5f499f2353ca4174a',
  },
  'node_modules/@ondra/cordis-plugin-ondra-bot-dingtalk/lib/index.js': {
    '97c93f927433c02535a2ea6aa7915ce7cfb007cff1ecd43e09048d569cb1558a',
  },
  'node_modules/@ondra/cordis-plugin-ondra-bot-feishu/lib/index.js': {
    '40d72c367797bc91d465dfd10ec0633abc7554bcee9c5ccf32aef72b592dfa08',
  },
  'node_modules/@ondra/cordis-plugin-ondra-bot-qq/lib/index.js': {
    '3d688b00d06fe3a63012c46d5c6bb0deb22e434d69ffada628d6d05662b12749',
  },
  'node_modules/@ondra/cordis-plugin-ondra-bot-wechat-claw/lib/index.js': {
    '0b7257cace78125371e4f364dd3606073a4068def7fe0437d20885649100ef9f',
  },
  'node_modules/@ondra/cordis-plugin-ondra-bot-wecom/lib/index.js': {
    '0ba47de8df201f4f8968a1d4562138247eedd701e281560a693b0d654e7e70fa',
  },
  'node_modules/@ondra/cordis-plugin-ondra-dialogue/lib/index.js': {
    '19956cf55c737b0c96d1bfd47b6c23371be803bc8edc59284518cc2c3947ff83',
    '1e50ad1a6b2a68c91fa25da832cfa086bf6f0d1488f32523306da0ebd8d3b26e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-dialogue/lib/service.js': {
    '350b53b561d5e38e4434a342a52574c23e0c8ac63730977763174e96451c467f',
    'f50527579af1b934cd0fdf55b0375676b4e63fa44cb56e2e14dbb87bdcc17750',
  },
  'node_modules/@ondra/cordis-plugin-ondra-emotion-express/lib/index.js': {
    '4997b84d03b80c69ac040b2c36ba50c605c158254557901b422f3978be41f045',
  },
  'node_modules/@ondra/cordis-plugin-ondra-first-meet/lib/index.js': {
    '1dcee1e8c56c7ba73619bb09c6097580c328c708b9d10dcd861bcf9bfc612e17',
  },
  'node_modules/@ondra/cordis-plugin-ondra-first-meet/lib/progress.js': {
    '2e2cb4160db9a7658773be28dad1897961d4803c899016c5fa464be79ed60687',
  },
  'node_modules/@ondra/cordis-plugin-ondra-first-meet/lib/service.js': {
    '043fbd91dfe24f5bebd520f4369bb1c4168596df7545075a13595f1c9cde356a',
    '585fe80b6bc96b48f97448f656b9206b65999071b32300377e70581e03c99ef7',
  },
  'node_modules/@ondra/cordis-plugin-ondra-first-meet/lib/store.js': {
    'db5d2a19e2d3afd6f0eb4f4596ce8f69f7af8ac4bed3a061027e08d6fa7fc575',
  },
  'node_modules/@ondra/cordis-plugin-ondra-first-meet/lib/types.js': {
    'ab33b806da2f2cb377a966ca79f25e2af7e164a214a47e723f8500b1b5f1d467',
  },
  'node_modules/@ondra/cordis-plugin-ondra-forget-right/lib/service.js': {
    '2f6d59fb7cd5243eda52d9c72a717601a74ade4e9a17a263fc590385f96e5aec',
    '3ed0d03e5c281e801c177ba5f006a31980bed5427831d2a428d7e433f6cf9e7e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-install-doctor/lib/index.js': {
    'b9471a64ef100e59817212c01d378de818f64f3a85b68db3206883e7a99a8e70',
  },
  'node_modules/@ondra/cordis-plugin-ondra-install-doctor/lib/source.js': {
    '23347fdeb4ef3103f6984531fea26b31cf5b14de147ad49922d59781b151b4c1',
    '81aea2dfc0209cf11f66d8b7b2c8d62cd564f1d965d4795ee00b01866cb50f10',
  },
  'node_modules/@ondra/cordis-plugin-ondra-lexicon/lib/index.js': {
    'b31a039ee694c6808c5446793a06f6a15367932759949282694538f88c34d0c2',
  },
  'node_modules/@ondra/cordis-plugin-ondra-lexicon/lib/service.js': {
    'b4a89d24b03069b8badf44863fd3479957c0c6ec88781073204f65b54a439ad9',
  },
  'node_modules/@ondra/cordis-plugin-ondra-lexicon/lib/shape.js': {
    '0eb53abb5bb4356ab8f040eac35c8df355dfc24c5ff511cd1f20dc88f0592fa6',
    'c45aeaf121160bddad85ac50fa89ed67e540af1b4411965558c9a0ba742ecc6d',
  },
  'node_modules/@ondra/cordis-plugin-ondra-live/lib/branches/lunar-js.js': {
    '9f5c80479066b3132cf6b8fe31cefdc51b499014a515d3e1ff09289021fb3fee',
  },
  'node_modules/@ondra/cordis-plugin-ondra-magpie/lib/user-api.js': {
    '96b1eb342acc1682ac5c98897931f46b5977f6910110e902b26d94f34198c985',
    '55c9632769a5e1eee3abaf81d82d28185669089f5e94f01aae97b70e403da7fd',
  },
  'node_modules/@ondra/cordis-plugin-ondra-magpie-llamacpp/lib/index.js': {
    '2d431e609420b8fe6a678ae1d45672196dc6dbf7a48146e565aef8daad94e5ac',
  },
  'node_modules/@ondra/cordis-plugin-ondra-magpie-llamacpp/lib/service.js': {
    '56df7dfea83e48b1f113f4b237950fbeeb8f46f20a2c9dd672f6ac28f3dd9614',
  },
  'node_modules/@ondra/cordis-plugin-ondra-magpie-llamacpp/lib/settings.js': {
    '8d5ef729fec47d2a602bfcd0a180cd3c063dc1a9e595522c1c456216cd410f04',
  },
  'node_modules/@ondra/cordis-plugin-ondra-magpie/lib/index.js': {
    '6752a930a938661bf5c35d20ffb951e266da927e21e84ab715e63cea6a5837d7',
  },
  'node_modules/@ondra/cordis-plugin-ondra-magpie/lib/service.js': {
    '80008bc79cc4f5d10aa2942a62e9df618ce328ddfce6a632a2b5fcbf0556c427',
    'ce12e3c528436d855c954b9df972299c6a58c1bb0c227aec46709773eeef5f8b',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/fts.js': {
    '7b1db0c69e5b949dab6b2051b4e932c310d9dc0982aced162ce2415197f2d1c0',
    '45a25efc8059748a2722a8c9e1fb63d9769fa8d375b759b7f2fbd4e4b875bd32',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/index.js': {
    '3c33a86e370fd7c3f3640bfd4087d70e2917eedfeb0e1d4ba15885282f210929',
    '6e87ef45f516ef8844d4e24418ab9b8ca659f8a57a23e03595bc70bd60f5856c',
    '6f9147f492365234e4fe765376347890d5b5bef1f18bf7c7e79733fb5b329e5e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/repository.js': {
    '158724a77ada881da2934b83c5d5423fe316be85b470dc4994982acf179f34fb',
    '4b96d920f519b1048e59184971d1d1f6561bb428acd83d6ac950bd1657fb33cd',
    'c7baf792d4802a34713f41af7aa2b4e38f46956294d43ec10055941de28ee8d3',
    '828f6e348ceebf1423d2177bce02e6405ebb44e486d92120caccaea315061dba',
    'e4e3bf775a73968a8e085bbb644c4b8993319a834cd5882d963ad67c9326c871',
    '35a0bc5dd8e6cea282f1f91296387e19bbca0f0c49e03e2a22b179facca980d3',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/schema.js': {
    '298695e032c3a38ab3e1b6aeaf2e2dbfd7d72d03d0288159e61a3cdde930e1cc',
    '7c264953d6ca515c7ff3d701e1662269525302b5b22d2164f9fe9f98eb03d2f2',
    '90e7da2876d25c0902a2318d362271fa78e8c29fa7294fa8944d8b0283c599a6',
    '5c1b6e1cd9d07484a969f2af16c1f1725232bede607c22a361ca73f15498a6e0',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/parse.js': {
    '1843b8bfe3966291979dc0067625ab4c69f4731de64def5bd2e494123a688af6',
    '6a796efad59de7e96b70c2df1f4d7f0eea465274af9fe7e3d5e70da3dadb3003',
    '3654abd8b3f28bbc06bfc3fab1a736dd6894772520b5e10b1fe8919a4f4a3791',
    '90937c4b5a03e7a0ad0e9b426ef4d6c3807831445f8fc1b0b4aaf8be12485118',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/prompt.js': {
    '6b18eeec497fd070688f0a6d2c9ab5bb891efa93bf7ab87ce292533112cc88d9',
    '7f9175ee58a1f1de975a4ea1fe57b018fc1e042bde7ad1a3262c31061fd6bd01',
    '9cbd646fd159757a7f961b6d41e1d386c2788f9f87ba9634ea87b1b04123d59e',
    '2e359573514aedf0405f6c6c32bbca3fe5b9691060e5276fe6c22aa53b034c77',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/service.js': {
    'ece04848e485a2811a838fa52bb5cc592b7419f6e796c5e97006e6cd7ee52ae8',
    'd16b8d96aaaf97bd095e9d56c07bd71ba3c0aba8673201aadca837be290acbd5',
    '74ec37bd9f96168044ca7c266b79d022e77f96fc4287b39e2e74b34b793a8a26',
    '92ea501744c8bc99e3f20800e5f54e77f8372ddcc160c773739a0b2762b68a69',
    '0b77bcab7e93df485e5f14919760d01331572c1a090c309ee04c905f210a74f4',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/verify.js': {
    '9f56be404ee61111a5eee3e8ed924e2eda87e42d4ffd1f5f4e73767f62b5bf71',
    'd0d86fa62495665ccc905126e0d5f728355c2a08ed9d11d8c1fd8999000e02b3',
    '0793b7a6d120d5815f6e2505ff54c0b9c2ca844d39026261e64a343e55cb82f2',
    'f900abff0ef0ab74a1d898cd41bfc4048f411719987df8850848e8043f5d0050',
    '93b0001f0f6c3bbda1d11b19b511af3ab1e287faa88857fadea3196f8736e4d2',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-intake/lib/index.js': {
    '89d020de66027aba08824d84b4edcc6ab4d3fe355bb8fa23ac47d4d4d913eaa9',
    '468d3ebc743f3ad5861305eb1f2b5334ef9e5f242725dcd6b5eccdfddf6bfbbd',
    '1d858f36b0af7d32afe3600ad16a5b7d6cfcc67b1b3dfaeb49e230d5c901fbe7',
    'fb85eb4cbe14c79f3fc00f261845ef42ac759ee614ebfe646de9a5eb7f9a0ccb',
    'd2df175ec0e8e9f83a93b68be02275fb4d6c6873412cdbaaba62e756e4df0077',
    '7988d123bdff91a2d23f4c1dad96f72e43a959694b8c1743665b191015338ce0',
    '0a6c9aeb80e4186422f084b314b5f58b50da8df20ae24a40ce6ad92b77128bba',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-prospective/lib/service.js': {
    'c716374a599e0637dd328704793f34e743ff9c202bdbebd465d3e3a6e26cc163',
    '2bd8b9e6c92efdad6424919ff968bd9eca1395169408eb0e7d0d0504f11b023b',
    'dd398a4b9966065f62b4a992bf3815ab5fb9a5d6e27bd4d0f0eb0bdc617d61d8',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/explain_tool.js': {
    '0094740e3de35ba6f761f9b04877caaa22cfb9522f1ecaa8cbd3c966f26d1372',
    '22a0430418cb4f1a6a6b19337cc3f96d90bb06aae8a2ba2e4c036e513cdda450',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-assemble/lib/index.js': {
    'c3ce066ee4cbc53155301222a1481e9ba682e41b248686b35c102af2bb0253be',
    '096451a0f583da5203af86bac5f98325c99b0b20c6c029e8708dabda36dd9c52',
    '6e9b61754de90b055906780bbd46d8d816d427e6ec0e71ed043fb6bb23697072',
  },
  'node_modules/@ondra/cordis-plugin-ondra-privacy/lib/egress.js': {
    '5957dd99a4a748f9cf0f9d134f3e80dda7354de709ad62918bf917d6ca44cee7',
    '6ba87eb23673cdd8c216d2274bcb1d5acb95ac7ffa99b9afac60434e394049f4',
  },
  'node_modules/@ondra/cordis-plugin-ondra-proactive-gate/lib/service.js': {
    '1f66f0acc64b54c94bc3237d6947ceb27eee8c007d0cfe28d1e7adbffefcc06c',
    'c0bc6d48dbc9a5aae84b7630225c04e7e27588b0d196fcde3d2b89a866215ef7',
  },
  'node_modules/@ondra/cordis-plugin-ondra-prompt-inject/lib/index.js': {
    '7d203d00dd9106066aab5654d44b8b03059cbf51234f521f0f6c56604c41d5f0',
    'fa4c80b41443b49dbe361b1b08385086dd543b12ad778b78a6dd482cb6a5811e',
    '20a29becc443a8daa42a97e32f092f4c7c22b3892579cb9e68fb6b86eec49da7',
  },
  'node_modules/@ondra/cordis-plugin-ondra-startup-check/lib/checks.js': {
    'c8ad3ef8f65eb8c96c5485244070e40a744e9906ccda3a5b3a500f41cbbb64d2',
  },
  'node_modules/@ondra/cordis-plugin-ondra-startup-check/lib/index.js': {
    'ab3fc7088124d4cf2c0c2edb22e5b5b16c0155d721660880780cde2be41ad5c2',
    'ed43c759b0fdf7ae397c5fb32b4bf90d70961f14de5a9461a6c315ebfb4b8625',
  },
  'node_modules/@ondra/cordis-plugin-ondra-startup-check/lib/service.js': {
    '6af93b0add326e252d4cdf80a1db16d19e4e8636d031188dfa5184beac66d342',
    'ffcba61bed7c8d2dba20172f78e56f955a896930d6e0e0949133c4e032abc517',
  },
  'node_modules/@ondra/cordis-plugin-ondra-startup-check/lib/source.js': {
    'a6d08b20e9ecccfdbf6ceea4ca8e7972014a9372c7008e9af548aef34b95efe3',
  },
  'node_modules/@ondra/cordis-plugin-ondra-store-json/lib/index.js': {
    '773b3415a45b0c9d2a0ac4170a647ebf974b993a8d8fe9ef7706298a8a64c169',
  },
  'node_modules/@ondra/cordis-plugin-ondra-magpie/package.json': {
    'c858e17d9e526d0bf01694ab79a44a642121e5cb6e8efdddc8b1ac6e6c407044',
  },
  'node_modules/@ondra/cordis-plugin-ondra-dialogue/lib/desktop_turn.js': {
    'd6f4b630d282b3e91b97655273056571789b550697f3575c649500e9882c5a62',
    '0503cf791eb5c67b0a8cf22d263817ad0e5fadf3f0668596127a8ee183bd289b',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/index.js': {
    '76a336e497c7d91f41ce84bd5ce9e75a6fd08a340a5df7f13ecabafc1fdeabe0',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/passes.js': {
    'e3b72446fd21c5112eb1b431ce410bd577ae06ce64f90f2c53046bc366ed600e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/service.js': {
    '1c7b5b5712e3109a3f8d4df4731ca3de7d7e27ae07042672fbad1b3ec511c72d',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/settings.js': {
    '5e642c8be6c0ace290b80a7f093f84e2a388956661eb548d8aebdd992c23dcb3',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/text.js': {
    '5294638836d634def10d0332c86520f0bf8395cf0fd3459ab0aab77d6e95e60b',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/types.js': {
    'd0d12ef2a266aea3857701cf7e7e519fac3166f045ab5b8254865bf51dfe548f',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/package.json': {
    '52abad7fedb7cb2dde05251b54d88ee37eaea91498eaaf804faa6f0d852fc598',
  },
  'node_modules/@ondra/cordis-plugin-ondra-proactive-reason/lib/desktop.js': {
    '43240a9db9fc11d069d3b2036c4dc269fa3b965d953b857447ab1ea51cc6bba0',
  },
  'node_modules/@ondra/cordis-plugin-ondra-proactive-reason/lib/life-share.js': {
    '051b7a8abc450a602a5e44043c6bfb6e8914dc075823505ee0578fcb152d9abb',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/package.json': {
    '81cec501c8f162180e8e0f427032e7c0efce3886fe432a76e98f89ea364afdac',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/index.js': {
    'd58366a8d95eba714b4e01ba8c75234ec0b29471dc28d3c424b4236fbf9e2efc',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/service.js': {
    '76516afd0db4f5e088f25a31ac1d5cb9e5fa1316b9261e941530ca68c5f8efda',
    '09ff820d4cc0cba3478de723bae07f1889234a0dd8cb4f74241f9b0d64f7d6aa',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/progress.js': {
    'a028e30a01745473a50c892774723c58a5b3ca706c0a19e6c6c4e5ef243d1a00',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/settings.js': {
    'd75e73ce8bb9d3df7feb60cfba99018c1d9e75410ec39afdbc35080bd6b860e0',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/storage.js': {
    '33a7660e9142c22c84572fcf8568204c9a352e217e105c793326df93ae28e68a',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/types.js': {
    '684ba8d00b54200d9effef1457c11f69c3afa6b53d76285db8c72e9d16fc85bd',
    'c2409328cfcd4af88a1ccf01914dafd8e327984bd22f4147ecc6ed862ea5ef44',
  },
  'node_modules/@ondra/cordis-plugin-ondra-rhythm/lib/service.js': {
    '420df9e144b59fbad0fe4134280457a6ca054b5e166e74466d554f9447a71fdc',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-assemble/lib/sections.js': {
    'c7aec9641a12bf88f4e2107bcaed79062028c2efc8851bf51de25e54a36e357a',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-assemble/lib/service.js': {
    'eaf75afcf0483842f8fa4b78341c331e7c2454a95505fe077d0d9f6e864742a8',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/index.js': {
    '58f2d26d4a5f6dea1b20d0d859c948a4a487f8f004b3ba6a6c9372a24c6eff47',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/kernel.js': {
    '517ef1ecc40c430b4ddceecf51a46a66958e285afa57ce79f3fb07efd4618d5e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/service.js': {
    'b7f062eecf21cb4f2a049f5e3100f0c98612e8dabce4f30a9dac18f5d7e01cb6',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/settings.js': {
    '1248bb1e957fb759e6c6ef36e00fbbfe7ca861eaf0435e38827c77265422c1ac',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/slots.js': {
    '4a90534c54701c0551cf3a2cc2d8a5e79155b2cd337fba729344fafe75fef68d',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/types.js': {
    'abf0175b247c854efd28ec9fdeaade4b89262f06f030016ba4099ac114c1fa49',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/variants.js': {
    '42a0e72cb97df78bdfbc72c7aede01d58aadfd7f41c0cc02755cfa4ab6b62817',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-vars/lib/service.js': {
    '4e680345d7e8bf1c403830ca162b441450fddd3b139a37a721b97cd3e71dfb25',
  },
  'node_modules/@ondra/cordis-plugin-ondra-first-meet/lib/settings.js': {
    'c279625ed59b6bd859a377379fc835113700359b4cefeb80b5ef767d75c9bf86',
  },
  'node_modules/@ondra/cordis-plugin-ondra-prompt-inject/lib/types.js': {
    '80dba858be9a22fc4dd05be6acb16241294473c410944ecebd0928165c425afe',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/agent-stream.js': {
    '3d1a365df712f7af6250b89d5a25cdb60fa9e4549e5deefb75b1e029dbdd7d3a',
  },
  'node_modules/@ondra/cordis-plugin-ondra-filter-chain/lib/review.js': {
    'a5dcfb825cde244adf32c693d236ba747a5135b72d8f5b22e3f0824568d706e7',
  },
  'node_modules/@ondra/cordis-plugin-ondra-oral/lib/settings.js': {
    '27daaff95a7648fd3cfa440f6e6bcd4afbed2c4cf3879fc9c726b474af47ac44',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-vars/lib/settings.js': {
    'b401d700245e6540fd393a2f9b7f941de0e76685ea41af525ee6c68974dceedb',
  },
  'node_modules/@ondra/cordis-plugin-ondra-persona-core/lib/persona_text_tool.js': {
    'a3d5d4cabc70f4fb3db77942a4dc3f311e2268776f35c90e89823a6e60b0fb20',
  },
  'node_modules/@ondra/cordis-plugin-ondra-drive-gap/lib/index.js': {
    '289cbc4687eb73874e26151eddedb3219448a7975ebbdacabbd3c012361dea52',
  },
  'node_modules/@ondra/cordis-plugin-ondra-drive-gap/lib/service.js': {
    '556f6ffd005ed0cc823976d29606fd0be288c545377d9dd9fa2e6f9a267ea534',
  },
  'node_modules/@ondra/cordis-plugin-ondra-drive-gap/lib/store.js': {
    '99dfdb6bea1e73a8026a0b4ddad38dff69c94e99ed687fcb4230112c927eead1',
  },
  'node_modules/@ondra/cordis-plugin-ondra-inject-dedupe/lib/index.js': {
    'fd8826139da4353a64e0d0f7e8560d0b5b410836adb7995a23a58aee4360d5c8',
  },
  'node_modules/@ondra/cordis-plugin-ondra-inject-dedupe/lib/service.js': {
    '43625231e8e4d73ee683e63f038854056088f886d6739ee6ff0d11efeb16ad15',
    '664cb4ae454043293138d7139086294520278e975d087e1789c5fb74f75b957d',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/stability.js': {
    '1ce926e450da26ca02e266715d64c9e8cb8bbb719fa87bd58bb3d4845ef329e9',
    '77ede26fbd94be94f1bb09db43a0746b72996bcc8710fd53564e0d3bd3c3f6c4',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-dedupe/lib/service.js': {
    '08656ce3a8bdc9daa5ed3ae07978454ff5e451dd506cd9e7434a83e90300ef01',
    '8a8f9ee0abb3416d71856016e95350fbf1d2dbb645f9d46e92d078f9c2f0f25d',
    'bb3fb42b3c3d78f0a2b0dad159c08c9f42f64a8e9dcb287d34a10b778acfa2e5',
    '5b4716eb9dbd114db3efdf3360fb98774b877d8d16f95aa7eafac608fa3a5f0e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/settings.js': {
    '5fb99e9dc68cbea359803aaa024f110910291d7039e2802f355ebc79f5593af0',
    '85f5b8b17702dcb7c9b24527852bbe073c531b5d3cca66a8e77b9de79d030763',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/service.js': {
    '4d5ab99b99a13173b2578ce2afed7cdf93fb23b8968ca86297525afa9bf05e18',
    'eae51c5edb9939c2329ac91cafd8e54588e9a28d87e445b7b85e3c48cbac4bc7',
    '82dda864236d949554038322dd1b81b98425c8fd20f955f109bb8d2ec1d0c5f5',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-humanlike/lib/service.js': {
    'd09face48cde2e5d74fa4e29660907806aaf22c6af48579f7d76d00103f6abb8',
    '1ac762c481e5e2b26fa98f627d8eb07da4108e840756fc5aacd3f30be311fb94',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-intake/lib/gap.js': {
    '9a30633250d0e8ed75912c7d880b985c8bdca92e4f21e7c27c7f91f2b97d3831',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-intake/lib/promise.js': {
    'e990c5dbe5161019bf499b645509dc0324022c7d69be2d1ee343d79fd119cd81',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/pools.js': {
    '4b481cb3e74777d399d5aac164373f5b2917c9d668109cecee50bfc074b5e748',
    '1276650ed02e7da4e3f006b6ba44d309dfb89a50a9437056bcba1569efaf4904',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/service.js': {
    'e48593e867a52c18f5406a7cc174734b851f0ba40e966cd5b298110687a6d1a0',
    '2b2227a1a52334b368f0412573883652866d667e92523d884b46fa44924febae',
    'ccdb506d16cb5e41246dd54b76219253b5bcb833e2d4498ed81878c7bb7eb964',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/store.js': {
    'a8e584177f03ad70dc69b3c8f8a4d5ee000a43a46b3c5ff575f2a7cdb62d8641',
    'beda677e45ba497244a951bc38de7e5cb5f29adaeef68536e983d21088c5dc91',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-prospective/lib/schema.js': {
    'bdfff98b42267bb8b60425e19f6438b82d3c4942de3e03d0bbb9476a1186321d',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-prospective/lib/store.js': {
    'af6d4d0a526ac728037832b2856c0918c7d5df428a065a7faa73f306ef35d621',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/inject.js': {
    '0fb1b9f2dc0ffbbacf9bb4e6ec33b54f96e94f71c2642a2f76fbecd09a4e3ca2',
    '2ed60628e6c5e0de0dad4df3819ef51ad67f090f1c58abb050c9fd95be81c757',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/lexical.js': {
    '2f8621724308597974eeaac5503fbd5eedacb9aaeb9a70a2653a2c5beec5a218',
    '2e2a421218a97be0d7f5e2708e4f1733745b2a5376789b92ce259df437fdd9ee',
    '01eb77e17826f2ca3242e9e370f6cb27beef60271cadf4b521475e748d9cf3f7',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/service.js': {
    'f0ce497251cb2ada9c7b332e807b3cef67a7e3ee114a4aea0e8d3c159a043e43',
    'f19e8ce951852e27f62ba89e341fa69367c008f3809237df2fb6c0f74cef4974',
    'bdbe517c40d1e9a3dee087042a61095a5bb1a78b668ee79720fd62fa0a54db27',
    '4c9bc2c9501068dc044a9c730042d39eb55cdb17d825fa87a8256ab6b4764852',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recognition/lib/service.js': {
    'f5d40770c9e2ac5c6afab963eb74ebf29ae059844d9554f78b1b445dd6f8e9eb',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-vector/lib/service.js': {
    'c4d99aa8965b16e75a5c675477d2ebf651fcfdb2681cbc61e0243abed50a180c',
  },
  'node_modules/@ondra/cordis-plugin-ondra-prompt-inject/lib/blocks.js': {
    'c9bbcef290dcafd2f9e98aad734f71c42a5b40bf04906d1b142319c674420c32',
    'f5e979c332c9672af89c8deb77a8ecafdc844210ac691aa6d8479e1468b8627a',
    '22763d538e421d5b5b45d9fb9acfadfbab29990ad51af85fa6de89815cb43bb8',
  },
  'node_modules/@ondra/cordis-plugin-ondra-prompt-inject/lib/format.js': {
    '196e9670d78bfc75e6f0f35d748c5484015a2e1d2016355730971c72704ed199',
  },
  'node_modules/@ondra/cordis-plugin-ondra-prompt-inject/lib/service.js': {
    'e807b4bb76412b3c0ea5ed199b8e6c413dff8e91bd5180c1404d5e9642c5f020',
    'd583a9abfba50eceae3eb1b19288b132f6f3cc3f885818db87f29d4d4359bdfb',
  },
  'node_modules/@ondra/cordis-plugin-ondra-dream-scheduler/lib/index.js': {
    'a590014a8281b375bcb35cd9ab5ce465f48ce1908bdf5fb741b031f16f75c836',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-audit/lib/explain.js': {
    'ba30b89a77760baf9a22e405571223c144d4854d2eaef55d82d2a8ae7661f361',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-audit/lib/service.js': {
    '949e1e42f07c84c7df49126f02a90d90b2dbd3993b48314bc4d523d06a184cde',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-audit/lib/types.js': {
    'd39f2cfe5bc1793e7253bba2d241975ac7ac54b5cc67ba35b755bc8cc908b7e8',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/ownership.js': {
    'b1817a0ce4461daca537494fd29eef217890535b140a92a5a10aa0fe3958d8a6',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/settings.js': {
    'a83d3f0a2af1a3084f1dbc8011792bce5b81f28f6560c3913cfb65336f7c8e26',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-decay/lib/service.js': {
    'ed406602e72569a5cf67e07a6711e0dfe890bf22bb05fe36f994483c590f2912',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-dedupe/lib/evolution.js': {
    'f2b7130d95fb9204a657b2cf737cc02e3ae28937ca772a27bab0a17af8d2bbb8',
    'e259230e3aca7df7390a7a159b892f62ecad6c9d76a02446e842afe9c6e955c7',
    '2a0aa851049bf7ff6396e6074e44afc79a38796158912e371a507daef87e2913',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-dream/lib/branches/lightweight.js': {
    '68c4826cf989e1e90f28bca375c430777d9e9747625c0074f48cd05f2061a22e',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-dream/lib/branches/surreal.js': {
    '17c769a7203a906b2270b430f26a08b2e39a66aa196d10ad2a6dff80506fef06',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-pool/lib/settings.js': {
    'c1fd99ad913f33c7a78dd7e8299a87ba172ea315c2e7fb7a4ac088009d34a013',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/score.js': {
    '35e74e9224f174761216ba4e4dcfc8047553d6afc392fa561a409dd7280e60fb',
  },
  'node_modules/@ondra/cordis-plugin-ondra-inject-dedupe/lib/ledger.js': {
    '6182dd923277b720095580936d40192161a474c8d48b98f8351d25b760fe425f',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-extract/lib/index.js': {
    'f831e2f317fdeb01918ea3c4a092e1285ac4ee5ada25f4268ef466d64705ae76',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/types.js': {
    '5600909ca3c860ea75bd257075849ec2fa0bcc2abd1a98e3060722c78383d64f',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-graph/lib/weights.js': {
    'b8518c2294287fc2f969095260ba03f20f1a54baf425d7c8941c81185a53c044',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/fuse.js': {
    '0c47b9ea13c9e94e1aea5d7a8211a64bc48532daebf5275afc0a2f1e58c5def9',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-recall/lib/types.js': {
    '6bff82aeaf7a7b25433e1faec48cc7349c04cfe8bbaa7363f3d8a2f62f6fb2ec',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/progress.d.ts': {
    '3984f17c02b592e8de4540841f2e6a659282fefbf09549694f2cad6b3de64b62',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/service.d.ts': {
    '5c080752fbf70466cf113e5c22e6c6dc67ffee44fcb435cefe48c1194f0b60da',
    'e5bd0e53ba435a90a244533618832c683484cbc4c4b907cffc03a98ff7141e23',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/settings.d.ts': {
    'e603d7dcb40c125f65316b4b78bd4eca513f811bea449ddbf9ccf937fe3bb2d6',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/storage.d.ts': {
    '6dff29f4a857cb706f9d024412b69bc68d9097ea7f0cf9dd4319c16dc715faf6',
  },
  'node_modules/@ondra/cordis-plugin-ondra-relationship/lib/types.d.ts': {
    '5c0f8a1ff421beb7fc91e277ee90965fa49ce86c764787198142255ee3341b5a',
    'ff4c1afae58640f3582ce383018b95d27f2a2a12434e08d18abab3e4e2f2f1df',
  },
  'node_modules/@ondra/cordis-plugin-ondra-memory-core/lib/sensitive.js': {
    '0793def456ba32ed4420a46490814dacd50280cc6e379adc8686fc9ea7ecd72c',
  },
};
