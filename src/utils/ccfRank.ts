export type CcfTier = 'A' | 'B' | 'C';

export interface CcfMatch {
  tier: CcfTier;
  coreRank?: 'A*';
  shortName: string;
  fullName: string;
}

interface CcfEntry {
  tier: CcfTier;
  coreRank?: 'A*';
  shortName: string;
  fullName: string;
  aliases: string[];
}

// Curated offline CCF A/B/C venue directory (China Computer Federation Recommended Venues).
// Prioritizes common abbreviations, exact titles, and proceedings phrasing for fast local matching.
const CCF_ENTRIES: CcfEntry[] = [
  // === Security & Privacy ===
  {
    tier: 'A',
    shortName: 'IEEE S&P',
    fullName: 'IEEE Symposium on Security and Privacy',
    aliases: ['ieee symposium on security and privacy', 'symposium on security and privacy', 'ieee s&p', 'oakland', 's&p', 'sp', 'ieee sp'],
  },
  {
    tier: 'A',
    shortName: 'CCS',
    fullName: 'ACM Conference on Computer and Communications Security',
    aliases: ['computer and communications security', 'acm ccs', 'acm sigsac', 'sigsac', 'ccs'],
  },
  {
    tier: 'A',
    shortName: 'USENIX Security',
    fullName: 'USENIX Security Symposium',
    aliases: ['usenix security symposium', 'usenix security', 'usenix sec'],
  },
  {
    tier: 'A',
    shortName: 'NDSS',
    fullName: 'Network and Distributed System Security Symposium',
    aliases: ['network and distributed system security', 'ndss'],
  },
  {
    tier: 'A',
    shortName: 'CRYPTO',
    fullName: 'International Cryptology Conference',
    aliases: ['international cryptology conference', 'advances in cryptology crypto', 'crypto'],
  },
  {
    tier: 'A',
    shortName: 'EUROCRYPT',
    fullName: 'Annual International Conference on the Theory and Applications of Cryptographic Techniques',
    aliases: ['eurocrypt'],
  },
  {
    tier: 'A',
    shortName: 'TDSC',
    fullName: 'IEEE Transactions on Dependable and Secure Computing',
    aliases: ['transactions on dependable and secure computing', 'ieee tdsc', 'tdsc'],
  },
  {
    tier: 'A',
    shortName: 'TIFS',
    fullName: 'IEEE Transactions on Information Forensics and Security',
    aliases: ['transactions on information forensics and security', 'ieee tifs', 'tifs'],
  },
  {
    tier: 'A',
    shortName: 'J. Cryptol.',
    fullName: 'Journal of Cryptology',
    aliases: ['journal of cryptology'],
  },
  {
    tier: 'B',
    shortName: 'ASIACRYPT',
    fullName: 'International Conference on the Theory and Application of Cryptology and Information Security',
    aliases: ['asiacrypt'],
  },
  {
    tier: 'B',
    shortName: 'ESORICS',
    fullName: 'European Symposium on Research in Computer Security',
    aliases: ['european symposium on research in computer security', 'esorics'],
  },
  {
    tier: 'B',
    shortName: 'ACSAC',
    fullName: 'Annual Computer Security Applications Conference',
    aliases: ['annual computer security applications conference', 'acsac'],
  },
  {
    tier: 'B',
    shortName: 'RAID',
    fullName: 'International Symposium on Research in Attacks, Intrusions and Defenses',
    aliases: ['research in attacks, intrusions and defenses', 'raid'],
  },
  {
    tier: 'B',
    shortName: 'DSN',
    fullName: 'IEEE/IFIP International Conference on Dependable Systems and Networks',
    aliases: ['dependable systems and networks', 'dsn'],
  },
  {
    tier: 'B',
    shortName: 'CSF',
    fullName: 'IEEE Computer Security Foundations Symposium',
    aliases: ['computer security foundations', 'csf'],
  },
  {
    tier: 'B',
    shortName: 'CHES',
    fullName: 'Conference on Cryptographic Hardware and Embedded Systems',
    aliases: ['cryptographic hardware and embedded systems', 'ches'],
  },
  {
    tier: 'B',
    shortName: 'TCC',
    fullName: 'Theory of Cryptography Conference',
    aliases: ['theory of cryptography conference', 'tcc'],
  },
  {
    tier: 'B',
    shortName: 'PKC',
    fullName: 'International Conference on Practice and Theory of Public Key Cryptography',
    aliases: ['practice and theory of public key cryptography', 'pkc'],
  },
  {
    tier: 'B',
    shortName: 'SRDS',
    fullName: 'IEEE International Symposium on Reliable Distributed Systems',
    aliases: ['reliable distributed systems', 'srds'],
  },
  {
    tier: 'B',
    shortName: 'TOPS',
    fullName: 'ACM Transactions on Privacy and Security',
    aliases: ['transactions on privacy and security', 'acm tops', 'tissec'],
  },
  {
    tier: 'B',
    shortName: 'Computers & Security',
    fullName: 'Computers & Security',
    aliases: ['computers & security', 'computers and security'],
  },
  {
    tier: 'B',
    shortName: 'JCS',
    fullName: 'Journal of Computer Security',
    aliases: ['journal of computer security'],
  },
  {
    tier: 'C',
    shortName: 'AsiaCCS',
    fullName: 'ACM Symposium on Information, Computer and Communications Security',
    aliases: ['asiaccs', 'asia ccs', 'symposium on information, computer and communications security'],
  },
  {
    tier: 'C',
    shortName: 'PETS',
    fullName: 'Privacy Enhancing Technologies Symposium',
    aliases: ['privacy enhancing technologies', 'pets', 'popets'],
  },
  {
    tier: 'C',
    shortName: 'DIMVA',
    fullName: 'Detection of Intrusions and Malware & Vulnerability Assessment',
    aliases: ['dimva', 'detection of intrusions and malware'],
  },
  {
    tier: 'C',
    shortName: 'TrustCom',
    fullName: 'IEEE International Conference on Trust, Security and Privacy in Computing and Communications',
    aliases: ['trustcom'],
  },
  {
    tier: 'C',
    shortName: 'SecureComm',
    fullName: 'International Conference on Security and Privacy in Communication Networks',
    aliases: ['securecomm'],
  },
  {
    tier: 'C',
    shortName: 'FC',
    fullName: 'Financial Cryptography and Data Security',
    aliases: ['financial cryptography and data security', 'financial cryptography'],
  },
  {
    tier: 'C',
    shortName: 'ISC',
    fullName: 'Information Security Conference',
    aliases: ['information security conference'],
  },
  {
    tier: 'C',
    shortName: 'WiSec',
    fullName: 'ACM Conference on Security and Privacy in Wireless and Mobile Networks',
    aliases: ['wisec'],
  },
  {
    tier: 'C',
    shortName: 'EuroS&P',
    fullName: 'IEEE European Symposium on Security and Privacy',
    aliases: ['european symposium on security and privacy', 'euros&p', 'eurosp'],
  },
  {
    tier: 'C',
    shortName: 'SACMAT',
    fullName: 'ACM Symposium on Access Control Models and Technologies',
    aliases: ['sacmat'],
  },
  {
    tier: 'C',
    shortName: 'CODASPY',
    fullName: 'ACM Conference on Data and Application Security and Privacy',
    aliases: ['codaspy', 'data and application security and privacy'],
  },

  // === Databases / Data Mining / IR ===
  {
    tier: 'A',
    shortName: 'SIGMOD',
    fullName: 'ACM SIGMOD International Conference on Management of Data',
    aliases: ['sigmod', 'management of data'],
  },
  {
    tier: 'A',
    shortName: 'VLDB',
    fullName: 'International Conference on Very Large Data Bases',
    aliases: ['pvldb', 'vldb', 'very large data bases', 'proceedings of the vldb endowment', 'proc. vldb endow.', 'proc. vldb endow'],
  },
  {
    tier: 'A',
    shortName: 'ICDE',
    fullName: 'IEEE International Conference on Data Engineering',
    aliases: ['international conference on data engineering', 'icde'],
  },
  {
    tier: 'A',
    shortName: 'KDD',
    fullName: 'ACM SIGKDD Conference on Knowledge Discovery and Data Mining',
    aliases: ['sigkdd', 'knowledge discovery and data mining', 'kdd'],
  },
  {
    tier: 'A',
    shortName: 'SIGIR',
    fullName: 'ACM SIGIR Conference on Research and Development in Information Retrieval',
    aliases: ['sigir', 'research and development in information retrieval'],
  },
  {
    tier: 'A',
    shortName: 'TODS',
    fullName: 'ACM Transactions on Database Systems',
    aliases: ['transactions on database systems', 'tods'],
  },
  {
    tier: 'A',
    shortName: 'TKDE',
    fullName: 'IEEE Transactions on Knowledge and Data Engineering',
    aliases: ['transactions on knowledge and data engineering', 'ieee tkde', 'tkde'],
  },
  {
    tier: 'A',
    shortName: 'VLDB J.',
    fullName: 'The VLDB Journal',
    aliases: ['vldb journal', 'vldbj'],
  },
  {
    tier: 'A',
    shortName: 'TOIS',
    fullName: 'ACM Transactions on Information Systems',
    aliases: ['transactions on information systems', 'tois'],
  },
  {
    tier: 'B',
    coreRank: 'A*',
    shortName: 'PODS',
    fullName: 'ACM SIGMOD-SIGACT-SIGAI Symposium on Principles of Database Systems',
    aliases: ['principles of database systems', 'pods'],
  },
  {
    tier: 'B',
    shortName: 'EDBT',
    fullName: 'International Conference on Extending Database Technology',
    aliases: ['extending database technology', 'edbt'],
  },
  {
    tier: 'B',
    shortName: 'CIKM',
    fullName: 'ACM International Conference on Information and Knowledge Management',
    aliases: ['information and knowledge management', 'cikm'],
  },
  {
    tier: 'B',
    shortName: 'WSDM',
    fullName: 'ACM International Conference on Web Search and Data Mining',
    aliases: ['web search and data mining', 'wsdm'],
  },
  {
    tier: 'B',
    coreRank: 'A*',
    shortName: 'ICDM',
    fullName: 'IEEE International Conference on Data Mining',
    aliases: ['international conference on data mining', 'icdm'],
  },
  {
    tier: 'B',
    shortName: 'DASFAA',
    fullName: 'Database Systems for Advanced Applications',
    aliases: ['dasfaa', 'database systems for advanced applications'],
  },
  {
    tier: 'B',
    shortName: 'TKDD',
    fullName: 'ACM Transactions on Knowledge Discovery from Data',
    aliases: ['transactions on knowledge discovery from data', 'tkdd'],
  },
  {
    tier: 'B',
    shortName: 'DKE',
    fullName: 'Data & Knowledge Engineering',
    aliases: ['data & knowledge engineering', 'data and knowledge engineering'],
  },
  {
    tier: 'B',
    shortName: 'TWEB',
    fullName: 'ACM Transactions on the Web',
    aliases: ['transactions on the web', 'tweb'],
  },
  {
    tier: 'C',
    shortName: 'CIDR',
    fullName: 'Conference on Innovative Data Systems Research',
    aliases: ['cidr', 'innovative data systems research'],
  },
  {
    tier: 'C',
    shortName: 'PAKDD',
    fullName: 'Pacific-Asia Conference on Knowledge Discovery and Data Mining',
    aliases: ['pakdd'],
  },
  {
    tier: 'C',
    shortName: 'ECIR',
    fullName: 'European Conference on Information Retrieval',
    aliases: ['ecir'],
  },
  {
    tier: 'C',
    shortName: 'DEXA',
    fullName: 'Database and Expert Systems Applications',
    aliases: ['dexa'],
  },
  {
    tier: 'C',
    shortName: 'SSDBM',
    fullName: 'Scientific and Statistical Database Management',
    aliases: ['ssdbm'],
  },
  {
    tier: 'C',
    shortName: 'APWeb-WAIM',
    fullName: 'APWeb-WAIM International Joint Conference on Web and Big Data',
    aliases: ['apweb', 'waim'],
  },
  {
    tier: 'C',
    shortName: 'ADMA',
    fullName: 'International Conference on Advanced Data Mining and Applications',
    aliases: ['adma'],
  },

  // === Systems / Architecture / Networks ===
  {
    tier: 'A',
    shortName: 'SOSP',
    fullName: 'ACM Symposium on Operating Systems Principles',
    aliases: ['operating systems principles', 'sosp'],
  },
  {
    tier: 'A',
    shortName: 'OSDI',
    fullName: 'USENIX Symposium on Operating Systems Design and Implementation',
    aliases: ['operating systems design and implementation', 'osdi'],
  },
  {
    tier: 'A',
    shortName: 'NSDI',
    fullName: 'USENIX Symposium on Networked Systems Design and Implementation',
    aliases: ['networked systems design and implementation', 'nsdi'],
  },
  {
    tier: 'A',
    shortName: 'ASPLOS',
    fullName: 'ACM International Conference on Architectural Support for Programming Languages and Operating Systems',
    aliases: ['asplos'],
  },
  {
    tier: 'A',
    shortName: 'ISCA',
    fullName: 'International Symposium on Computer Architecture',
    aliases: ['international symposium on computer architecture', 'isca'],
  },
  {
    tier: 'A',
    shortName: 'MICRO',
    fullName: 'IEEE/ACM International Symposium on Microarchitecture',
    aliases: ['international symposium on microarchitecture', 'micro'],
  },
  {
    tier: 'A',
    shortName: 'HPCA',
    fullName: 'IEEE International Symposium on High-Performance Computer Architecture',
    aliases: ['high-performance computer architecture', 'hpca'],
  },
  {
    tier: 'A',
    shortName: 'SC',
    fullName: 'International Conference for High Performance Computing, Networking, Storage and Analysis',
    aliases: ['supercomputing', 'high performance computing, networking, storage and analysis'],
  },
  {
    tier: 'A',
    shortName: 'FAST',
    fullName: 'USENIX Conference on File and Storage Technologies',
    aliases: ['file and storage technologies', 'usenix fast'],
  },
  {
    tier: 'A',
    shortName: 'PPoPP',
    fullName: 'ACM SIGPLAN Symposium on Principles and Practice of Parallel Programming',
    aliases: ['ppopp', 'principles and practice of parallel programming'],
  },
  {
    tier: 'A',
    shortName: 'SIGCOMM',
    fullName: 'ACM SIGCOMM Conference',
    aliases: ['sigcomm'],
  },
  {
    tier: 'A',
    shortName: 'INFOCOM',
    fullName: 'IEEE International Conference on Computer Communications',
    aliases: ['infocom', 'international conference on computer communications'],
  },
  {
    tier: 'A',
    shortName: 'MobiCom',
    fullName: 'ACM International Conference on Mobile Computing and Networking',
    aliases: ['mobicom', 'mobile computing and networking'],
  },
  {
    tier: 'A',
    shortName: 'TOCS',
    fullName: 'ACM Transactions on Computer Systems',
    aliases: ['transactions on computer systems', 'tocs'],
  },
  {
    tier: 'A',
    shortName: 'TPDS',
    fullName: 'IEEE Transactions on Parallel and Distributed Systems',
    aliases: ['transactions on parallel and distributed systems', 'tpds'],
  },
  {
    tier: 'A',
    shortName: 'TC',
    fullName: 'IEEE Transactions on Computers',
    aliases: ['ieee transactions on computers'],
  },
  {
    tier: 'A',
    shortName: 'TOS',
    fullName: 'ACM Transactions on Storage',
    aliases: ['transactions on storage'],
  },
  {
    tier: 'A',
    shortName: 'TON',
    fullName: 'IEEE/ACM Transactions on Networking',
    aliases: ['transactions on networking'],
  },
  {
    tier: 'A',
    shortName: 'JSAC',
    fullName: 'IEEE Journal on Selected Areas in Communications',
    aliases: ['selected areas in communications', 'jsac'],
  },
  {
    tier: 'A',
    shortName: 'ATC',
    fullName: 'USENIX Annual Technical Conference',
    aliases: ['usenix annual technical conference', 'usenix atc'],
  },
  {
    tier: 'B',
    shortName: 'EuroSys',
    fullName: 'European Conference on Computer Systems',
    aliases: ['eurosys'],
  },
  {
    tier: 'B',
    shortName: 'MobiSys',
    fullName: 'ACM International Conference on Mobile Systems, Applications, and Services',
    aliases: ['mobisys'],
  },
  {
    tier: 'B',
    shortName: 'SoCC',
    fullName: 'ACM Symposium on Cloud Computing',
    aliases: ['symposium on cloud computing', 'acm socc'],
  },
  {
    tier: 'B',
    shortName: 'PODC',
    fullName: 'ACM Symposium on Principles of Distributed Computing',
    aliases: ['principles of distributed computing', 'podc'],
  },
  {
    tier: 'B',
    shortName: 'SenSys',
    fullName: 'ACM Conference on Embedded Networked Sensor Systems',
    aliases: ['sensys'],
  },
  {
    tier: 'B',
    shortName: 'CoNEXT',
    fullName: 'ACM International Conference on Emerging Networking Experiments and Technologies',
    aliases: ['conext'],
  },
  {
    tier: 'B',
    shortName: 'IMC',
    fullName: 'ACM Internet Measurement Conference',
    aliases: ['internet measurement conference'],
  },
  {
    tier: 'B',
    shortName: 'ICNP',
    fullName: 'IEEE International Conference on Network Protocols',
    aliases: ['network protocols', 'icnp'],
  },
  {
    tier: 'B',
    shortName: 'ICDCS',
    fullName: 'IEEE International Conference on Distributed Computing Systems',
    aliases: ['distributed computing systems', 'icdcs'],
  },
  {
    tier: 'B',
    shortName: 'IPDPS',
    fullName: 'IEEE International Parallel and Distributed Processing Symposium',
    aliases: ['ipdps'],
  },
  {
    tier: 'B',
    coreRank: 'A*',
    shortName: 'DAC',
    fullName: 'Design Automation Conference',
    aliases: ['design automation conference'],
  },
  {
    tier: 'A',
    shortName: 'RTSS',
    fullName: 'IEEE Real-Time Systems Symposium',
    aliases: ['real-time systems symposium', 'rtss'],
  },

  // === Software Engineering / PL ===
  {
    tier: 'A',
    shortName: 'ICSE',
    fullName: 'International Conference on Software Engineering',
    aliases: ['international conference on software engineering', 'icse'],
  },
  {
    tier: 'A',
    shortName: 'FSE',
    fullName: 'ACM SIGSOFT International Symposium on Foundations of Software Engineering',
    aliases: ['foundations of software engineering', 'esec/fse', 'fse'],
  },
  {
    tier: 'A',
    shortName: 'ASE',
    fullName: 'IEEE/ACM International Conference on Automated Software Engineering',
    aliases: ['automated software engineering', 'ase'],
  },
  {
    tier: 'A',
    shortName: 'ISSTA',
    fullName: 'ACM SIGSOFT International Symposium on Software Testing and Analysis',
    aliases: ['software testing and analysis', 'issta'],
  },
  {
    tier: 'A',
    shortName: 'POPL',
    fullName: 'ACM SIGPLAN Symposium on Principles of Programming Languages',
    aliases: ['principles of programming languages', 'popl'],
  },
  {
    tier: 'A',
    shortName: 'PLDI',
    fullName: 'ACM SIGPLAN Conference on Programming Language Design and Implementation',
    aliases: ['programming language design and implementation', 'pldi'],
  },
  {
    tier: 'A',
    shortName: 'OOPSLA',
    fullName: 'Object-Oriented Programming, Systems, Languages, and Applications',
    aliases: ['oopsla'],
  },
  {
    tier: 'A',
    shortName: 'TSE',
    fullName: 'IEEE Transactions on Software Engineering',
    aliases: ['transactions on software engineering', 'ieee tse', 'tse'],
  },
  {
    tier: 'A',
    shortName: 'TOSEM',
    fullName: 'ACM Transactions on Software Engineering and Methodology',
    aliases: ['transactions on software engineering and methodology', 'tosem'],
  },
  {
    tier: 'A',
    shortName: 'TOPLAS',
    fullName: 'ACM Transactions on Programming Languages and Systems',
    aliases: ['transactions on programming languages and systems', 'toplas'],
  },
  {
    tier: 'B',
    shortName: 'ICFP',
    fullName: 'ACM SIGPLAN International Conference on Functional Programming',
    aliases: ['icfp', 'functional programming'],
  },
  {
    tier: 'B',
    coreRank: 'A*',
    shortName: 'CAV',
    fullName: 'International Conference on Computer Aided Verification',
    aliases: ['computer aided verification', 'cav'],
  },
  {
    tier: 'B',
    shortName: 'ECOOP',
    fullName: 'European Conference on Object-Oriented Programming',
    aliases: ['ecoop'],
  },
  {
    tier: 'B',
    shortName: 'SANER',
    fullName: 'IEEE International Conference on Software Analysis, Evolution and Reengineering',
    aliases: ['saner'],
  },
  {
    tier: 'B',
    shortName: 'MSR',
    fullName: 'Mining Software Repositories',
    aliases: ['mining software repositories'],
  },
  {
    tier: 'B',
    shortName: 'EMSE',
    fullName: 'Empirical Software Engineering',
    aliases: ['empirical software engineering'],
  },
  {
    tier: 'B',
    shortName: 'JSS',
    fullName: 'Journal of Systems and Software',
    aliases: ['journal of systems and software'],
  },
  {
    tier: 'B',
    shortName: 'IST',
    fullName: 'Information and Software Technology',
    aliases: ['information and software technology'],
  },

  // === AI / ML / CV / NLP ===
  {
    tier: 'A',
    shortName: 'NeurIPS',
    fullName: 'Advances in Neural Information Processing Systems',
    aliases: ['neurips', 'nips', 'neural information processing systems'],
  },
  {
    tier: 'A',
    shortName: 'ICML',
    fullName: 'International Conference on Machine Learning',
    aliases: ['international conference on machine learning', 'icml'],
  },
  {
    tier: 'A',
    shortName: 'ICLR',
    fullName: 'International Conference on Learning Representations',
    aliases: ['international conference on learning representations', 'iclr'],
  },
  {
    tier: 'A',
    shortName: 'CVPR',
    fullName: 'IEEE/CVF Conference on Computer Vision and Pattern Recognition',
    aliases: ['cvpr', 'computer vision and pattern recognition'],
  },
  {
    tier: 'A',
    shortName: 'ICCV',
    fullName: 'IEEE/CVF International Conference on Computer Vision',
    aliases: ['iccv', 'international conference on computer vision'],
  },
  {
    tier: 'A',
    shortName: 'ACL',
    fullName: 'Annual Meeting of the Association for Computational Linguistics',
    aliases: ['association for computational linguistics', 'acl'],
  },
  {
    tier: 'A',
    shortName: 'AAAI',
    fullName: 'AAAI Conference on Artificial Intelligence',
    aliases: ['aaai conference on artificial intelligence', 'aaai'],
  },
  {
    tier: 'A',
    shortName: 'IJCAI',
    fullName: 'International Joint Conference on Artificial Intelligence',
    aliases: ['ijcai', 'international joint conference on artificial intelligence'],
  },
  {
    tier: 'A',
    shortName: 'TPAMI',
    fullName: 'IEEE Transactions on Pattern Analysis and Machine Intelligence',
    aliases: ['pattern analysis and machine intelligence', 'tpami'],
  },
  {
    tier: 'A',
    shortName: 'IJCV',
    fullName: 'International Journal of Computer Vision',
    aliases: ['international journal of computer vision', 'ijcv'],
  },
  {
    tier: 'A',
    shortName: 'JMLR',
    fullName: 'Journal of Machine Learning Research',
    aliases: ['journal of machine learning research', 'jmlr'],
  },
  {
    tier: 'A',
    shortName: 'AIJ',
    fullName: 'Artificial Intelligence',
    aliases: ['artificial intelligence journal'],
  },
  {
    tier: 'A',
    shortName: 'TIP',
    fullName: 'IEEE Transactions on Image Processing',
    aliases: ['transactions on image processing'],
  },
  {
    tier: 'B',
    coreRank: 'A*',
    shortName: 'ECCV',
    fullName: 'European Conference on Computer Vision',
    aliases: ['european conference on computer vision', 'eccv'],
  },
  {
    tier: 'B',
    coreRank: 'A*',
    shortName: 'EMNLP',
    fullName: 'Conference on Empirical Methods in Natural Language Processing',
    aliases: ['empirical methods in natural language processing', 'emnlp'],
  },
  {
    tier: 'B',
    shortName: 'NAACL',
    fullName: 'North American Chapter of the Association for Computational Linguistics',
    aliases: ['naacl'],
  },
  {
    tier: 'B',
    shortName: 'COLING',
    fullName: 'International Conference on Computational Linguistics',
    aliases: ['coling'],
  },
  {
    tier: 'B',
    shortName: 'UAI',
    fullName: 'Conference on Uncertainty in Artificial Intelligence',
    aliases: ['uncertainty in artificial intelligence', 'uai'],
  },
  {
    tier: 'B',
    shortName: 'COLT',
    fullName: 'Annual Conference on Learning Theory',
    aliases: ['colt'],
  },
  {
    tier: 'B',
    shortName: 'TNNLS',
    fullName: 'IEEE Transactions on Neural Networks and Learning Systems',
    aliases: ['neural networks and learning systems', 'tnnls'],
  },
  {
    tier: 'B',
    shortName: 'TACL',
    fullName: 'Transactions of the Association for Computational Linguistics',
    aliases: ['transactions of the association for computational linguistics', 'tacl'],
  },
  {
    tier: 'C',
    shortName: 'AISTATS',
    fullName: 'International Conference on Artificial Intelligence and Statistics',
    aliases: ['aistats'],
  },
  {
    tier: 'C',
    shortName: 'WACV',
    fullName: 'IEEE/CVF Winter Conference on Applications of Computer Vision',
    aliases: ['wacv'],
  },
  {
    tier: 'C',
    shortName: 'BMVC',
    fullName: 'British Machine Vision Conference',
    aliases: ['bmvc'],
  },
  {
    tier: 'C',
    shortName: 'IJCNN',
    fullName: 'International Joint Conference on Neural Networks',
    aliases: ['ijcnn'],
  },
  {
    tier: 'C',
    shortName: 'PR',
    fullName: 'Pattern Recognition',
    aliases: ['pattern recognition'],
  },
  {
    tier: 'C',
    shortName: 'Neurocomputing',
    fullName: 'Neurocomputing',
    aliases: ['neurocomputing'],
  },

  // === Cross-Disciplinary / Web / Graphics / HCI / Theory ===
  {
    tier: 'A',
    shortName: 'WWW',
    fullName: 'The ACM Web Conference',
    aliases: ['the web conference', 'international world wide web conference', 'www'],
  },
  {
    tier: 'A',
    shortName: 'CHI',
    fullName: 'ACM CHI Conference on Human Factors in Computing Systems',
    aliases: ['human factors in computing systems', 'acm chi'],
  },
  {
    tier: 'A',
    shortName: 'UIST',
    fullName: 'ACM Symposium on User Interface Software and Technology',
    aliases: ['uist'],
  },
  {
    tier: 'A',
    shortName: 'CSCW',
    fullName: 'ACM Conference on Computer-Supported Cooperative Work and Social Computing',
    aliases: ['cscw'],
  },
  {
    tier: 'A',
    shortName: 'UbiComp',
    fullName: 'ACM International Joint Conference on Pervasive and Ubiquitous Computing',
    aliases: ['ubicomp', 'imwut'],
  },
  {
    tier: 'A',
    shortName: 'SIGGRAPH',
    fullName: 'ACM SIGGRAPH',
    aliases: ['siggraph'],
  },
  {
    tier: 'A',
    shortName: 'TOG',
    fullName: 'ACM Transactions on Graphics',
    aliases: ['transactions on graphics'],
  },
  {
    tier: 'A',
    shortName: 'TVCG',
    fullName: 'IEEE Transactions on Visualization and Computer Graphics',
    aliases: ['visualization and computer graphics', 'tvcg'],
  },
  {
    tier: 'A',
    shortName: 'TOCHI',
    fullName: 'ACM Transactions on Computer-Human Interaction',
    aliases: ['transactions on computer-human interaction', 'tochi'],
  },
  {
    tier: 'A',
    shortName: 'ACM MM',
    fullName: 'ACM International Conference on Multimedia',
    aliases: ['acm multimedia', 'acm mm', 'international conference on multimedia'],
  },
  {
    tier: 'B',
    shortName: 'ICMR',
    fullName: 'ACM SIGMM International Conference on Multimedia Retrieval',
    aliases: ['international conference on multimedia retrieval', 'icmr'],
  },
  {
    tier: 'A',
    shortName: 'JACM',
    fullName: 'Journal of the ACM',
    aliases: ['journal of the acm'],
  },
  {
    tier: 'A',
    shortName: 'STOC',
    fullName: 'ACM Symposium on Theory of Computing',
    aliases: ['symposium on theory of computing', 'stoc'],
  },
  {
    tier: 'A',
    shortName: 'FOCS',
    fullName: 'IEEE Annual Symposium on Foundations of Computer Science',
    aliases: ['foundations of computer science', 'focs'],
  },
  {
    tier: 'A',
    shortName: 'SODA',
    fullName: 'ACM-SIAM Symposium on Discrete Algorithms',
    aliases: ['discrete algorithms', 'soda'],
  },
  {
    tier: 'A',
    shortName: 'LICS',
    fullName: 'ACM/IEEE Symposium on Logic in Computer Science',
    aliases: ['logic in computer science', 'lics'],
  },
  {
    tier: 'A',
    shortName: 'Proc. IEEE',
    fullName: 'Proceedings of the IEEE',
    aliases: ['proceedings of the ieee'],
  },
  {
    tier: 'B',
    shortName: 'ICME',
    fullName: 'IEEE International Conference on Multimedia and Expo',
    aliases: ['international conference on multimedia and expo', 'icme'],
  },
  {
    tier: 'B',
    shortName: 'IJHCS',
    fullName: 'International Journal of Human-Computer Studies',
    aliases: ['international journal of human-computer studies'],
  },
  {
    tier: 'C',
    shortName: 'TMC',
    fullName: 'IEEE Transactions on Mobile Computing',
    aliases: ['transactions on mobile computing'],
  },
];

// Build exact alias lookup and phrase matchers (longer aliases checked first to prevent short-token false positives).
const EXACT_ALIAS_MAP = new Map<string, CcfMatch>();
const PHRASE_MATCHERS: Array<{ pattern: RegExp; match: CcfMatch; length: number }> = [];

function normalizeVenue(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:proceedings|proc\.?|conference|conf\.?|symposium|symp\.?|international|intl\.?|annual|meeting|on|of|the|for|in)\b/g, ' ')
    .replace(/[()[\]{}:;,._/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

for (const entry of CCF_ENTRIES) {
  const match: CcfMatch = {
    tier: entry.tier,
    ...(entry.coreRank ? { coreRank: entry.coreRank } : {}),
    shortName: entry.shortName,
    fullName: entry.fullName,
  };
  for (const alias of entry.aliases) {
    const clean = alias.toLowerCase().trim();
    EXACT_ALIAS_MAP.set(clean, match);
    const normalized = normalizeVenue(clean);
    if (normalized) {
      EXACT_ALIAS_MAP.set(normalized, match);
    }
    const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(clean)}(?:$|[^a-z0-9])`, 'i');
    PHRASE_MATCHERS.push({ pattern, match, length: clean.length });
  }
}

PHRASE_MATCHERS.sort((a, b) => b.length - a.length);

// Very short ambiguous tokens are only allowed when standing alone or clearly tagged as acronym.
const STRICT_SHORT_ALIASES = new Set(['sp', 'sc', 'fc', 'tc', 'pr']);

const NON_MAIN_VENUE_PATTERN = /\b(?:workshops?|companion|extended abstracts|doctoral consortium|poster session|demo track)\b/i;

// Guard against broad phrase prefixes swallowing distinct conferences (e.g., ICMR / ICME / MMSys).
const FORBIDDEN_NEXT_WORD_BY_SHORT: Record<string, RegExp> = {
  'ACM MM': /^\s*(?:retrieval|and\s+expo|expo|systems?|modeling|computing|communications?|applications?|tools?|workshops?|security|signal|processing|journal|transactions)\b/i,
  'CCS': /^\s*(?:workshops?|asia)\b/i,
  'SOSP': /^\s*(?:workshops?)\b/i,
  'ICSE': /^\s*(?:companion|workshops?|nier|seip|seet)\b/i,
  'CVPR': /^\s*(?:workshops?)\b/i,
  'ICCV': /^\s*(?:workshops?)\b/i,
  'NeurIPS': /^\s*(?:workshops?|datasets)\b/i,
  'CHI': /^\s*(?:extended\s+abstracts|companion|workshops?)\b/i,
  'IEEE S&P': /^\s*(?:workshops?)\b/i,
  'SIGMOD': /^\s*(?:companion|workshops?|record)\b/i,
};

export function lookupCcfRank(venue: string | null | undefined): CcfMatch | null {
  const raw = String(venue ?? '').trim();
  if (!raw) return null;
  if (NON_MAIN_VENUE_PATTERN.test(raw)) return null;

  const lower = raw.toLowerCase();
  const exact = EXACT_ALIAS_MAP.get(lower);
  if (exact) return exact;

  const normalized = normalizeVenue(raw);
  if (normalized) {
    const normExact = EXACT_ALIAS_MAP.get(normalized);
    if (normExact) return normExact;
  }

  for (const matcher of PHRASE_MATCHERS) {
    if (matcher.length <= 2) {
      const tokenMatch = lower.match(/(?:^|[^a-z0-9])([a-z]{2})(?:$|[^a-z0-9])/);
      if (tokenMatch && STRICT_SHORT_ALIASES.has(tokenMatch[1]) && matcher.pattern.test(lower)) {
        if (lower.includes('ieee') || lower.includes('acm') || normalized === tokenMatch[1] || /\([a-z]{2}\)/i.test(raw)) {
          return matcher.match;
        }
      }
      continue;
    }
    const exec = matcher.pattern.exec(lower);
    if (exec) {
      const forbiddenAfter = FORBIDDEN_NEXT_WORD_BY_SHORT[matcher.match.shortName];
      if (forbiddenAfter) {
        const trailing = lower.slice(exec.index + exec[0].length).trimStart();
        if (forbiddenAfter.test(trailing)) {
          continue;
        }
      }
      return matcher.match;
    }
  }

  return null;
}

export function formatCcfLabel(match: CcfMatch): string {
  return match.coreRank ? `${match.tier}*` : match.tier;
}

export function formatCcfTooltip(match: CcfMatch): string {
  const rankLine = match.coreRank ? `CCF ${match.tier} / CORE ${match.coreRank}` : `CCF ${match.tier}`;
  return `${rankLine}\n${match.fullName}`;
}

export function formatVenueShortName(
  venue: string | null | undefined,
  ccfMatch?: CcfMatch | null,
): string {
  if (ccfMatch?.shortName) {
    return ccfMatch.shortName;
  }
  const raw = String(venue ?? '').trim();
  if (!raw) return '';

  // Extract explicit parenthetical acronym like "(ICLR)", "(MMSys 2025)", "(ACM SOSP '24)".
  const parenMatch = raw.match(/\(([A-Za-z][A-Za-z0-9&/\s'-]{1,18})\)\s*$/);
  if (parenMatch) {
    const inside = parenMatch[1].replace(/\b(?:19|20)?\d{2}\b/g, '').replace(/['\s]+/g, ' ').trim();
    if (inside.length >= 2 && /[A-Z]{2,}/.test(inside)) {
      return inside;
    }
  }

  // Extract leading acronym before colon like "ICLR 2025: ...".
  const colonMatch = raw.match(/^([A-Z][A-Za-z0-9&/-]{1,14})(?:\s+'?\d{2,4})?\s*:/);
  if (colonMatch) {
    return colonMatch[1];
  }

  // Strip verbose "Proceedings of the Nth YYYY" prefix when no acronym is present.
  const stripped = raw
    .replace(/^proceedings\s+of\s+(?:the\s+)?(?:\d+(?:st|nd|rd|th)\s+)?(?:(?:19|20)\d{2}\s+)?/i, '')
    .trim();

  return stripped || raw;
}

export function ccfBadgeClassName(tier: CcfTier): string {
  switch (tier) {
    case 'A':
      return 'border-[#b91c1c]/30 bg-[#b91c1c]/[0.11] text-[#b91c1c] dark:border-[#f87171]/35 dark:bg-[#f87171]/[0.16] dark:text-[#fca5a5]';
    case 'B':
      return 'border-[#1d4ed8]/30 bg-[#1d4ed8]/[0.10] text-[#1d4ed8] dark:border-[#60a5fa]/35 dark:bg-[#60a5fa]/[0.16] dark:text-[#93c5fd]';
    case 'C':
      return 'border-[#15803d]/30 bg-[#15803d]/[0.10] text-[#15803d] dark:border-[#4ade80]/35 dark:bg-[#4ade80]/[0.16] dark:text-[#86efac]';
  }
}
