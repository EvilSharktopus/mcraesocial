// src/data/cpArticles.js
//
// The country articles for Defend 2040, one per country. A block is
// [type, text]: h2 a part, h3 a section, p a paragraph. Students' highlights
// are stored as a block number and a range of characters, with the quote kept
// beside them, so a small edit here is found again by its words (see
// locate() in data/cp.js). A country with no entry shows as not ready yet.

export const ARTICLES = {
  china: {
    title: 'China, 1949 to 2040',
    // The turning points the map starts with. Students can reword them.
    swings: [
      { year: '1949', name: 'Mao Zedong takes power' },
      { year: '1978', name: 'Deng Xiaoping opens the economy' },
      { year: '1989', name: 'Tiananmen Square' },
      { year: '2018', name: 'Xi Jinping ends term limits' },
    ],
    blocks: [
      ['h2', "Part 1. The swings"],
      ['h3', "1949: Mao Zedong"],
      ['p', "The Communist Party under Mao Zedong won China’s civil war in 1949. Over the next ten years it took control of the farmland and organized villages into collectives, where the state decided what was grown and took its share of the harvest first. Mismanagement of those farms was a major cause of the famine of 1959 to 1961, which killed tens of millions of people."],
      ['h3', "1978: Deng Xiaoping"],
      ['p', "Mao died in 1976. In December 1978 a group of farmers in the village of Xiaogang met in secret and signed a contract that divided the collective’s land among their families. Each family would still deliver the government’s share and would keep whatever it grew beyond that. Private farming was illegal, and the contract included a promise that if any of the signers were jailed or executed, the others would raise their children to the age of 18. Yen Hongchang, the farmer who wrote it, hid the contract in the roof of his house."],
      ['p', "Yen later said that the next harvest was larger than the previous five combined. Local officials found out and threatened him, but Deng Xiaoping was taking control of the Party at the time and wanted farms that produced more food. The Party held up Xiaogang as a model for other villages, and within a few years farms across the country were being run in a similar way."],
      ['p', "Deng also opened special economic zones in coastal cities such as Shenzhen, where foreign companies could build factories and hire workers directly. More than a hundred million people left the countryside for factory jobs. According to the World Bank, close to 800 million people in China moved out of extreme poverty over 40 years, about three-quarters of the reduction for the entire world."],
      ['h3', "1989: Tiananmen Square"],
      ['p', "The Party loosened its control of the economy without giving up any control of the government. In April 1989 students began gathering in Tiananmen Square in Beijing to demand an end to corruption and censorship and a government that answered to the public. On the night of June 3, soldiers and armoured vehicles moved into the centre of the city and fired on the crowds. The government reported about 200 civilian deaths. Amnesty International estimates that hundreds, and possibly thousands, were killed. Public discussion of the event is still banned in China."],
      ['p', "Deng continued with market reforms. “A market economy is not capitalism,” he said in 1992, “because there are markets under socialism too.”"],
      ['h3', "2018: Xi Jinping"],
      ['p', "Xi Jinping became leader of the Party in 2012. In a 2017 speech he said that “the Party exercises overall leadership over all areas of endeavor in every part of the country.” In March 2018 the national legislature removed the two-term limit on the presidency by a vote of 2,958 to 2, which allows Xi to stay in office indefinitely. Officials said the change matched the presidency to Xi’s other positions, which have no term limits. Zhang Lifan, a political commentator in Beijing, called it “the biggest regression in China’s legal system” since the reforms began."],
      ['h2', "Part 2. Money, power and dissent"],
      ['h3', "Jack Ma"],
      ['p', "Jack Ma, a former English teacher, founded the online shopping company Alibaba. A related company, Ant Group, ran Alipay, one of the two apps most people in China use to pay for things. In the fall of 2020 Ant was preparing to sell shares to the public for about $37 billion, which would have been the largest stock offering in history."],
      ['p', "On October 24, 2020, Ma told a conference of bankers and regulators in Shanghai that Chinese banks had a “pawnshop mentality” and that outdated supervision was holding back innovation. On November 3, two days before trading was due to start, the Shanghai stock exchange suspended the sale. Reuters reported that the speech had angered senior regulators. Ma was rarely seen in public for the next few years."],
      ['p', "Regulators also had a financial argument for stepping in. Ant arranged consumer loans on a huge scale but supplied only about 2% of the money, which left the banks carrying most of the risk. New rules required it to put up at least 30%."],
      ['p', "The Party has quieter ways to influence private companies. Large firms are expected to have a Party committee. In 2022 and 2023, state-backed funds bought 1% stakes in two Alibaba businesses, a video site and a company connected to a web browser. Each stake came with the right to appoint a director, and Alibaba told its shareholders that the investor had “certain veto rights” over how content was reviewed. In February 2025 Xi met with a group of the country’s leading business owners. Ma was among them."],
      ['h3', "BYD"],
      ['p', "Wang Chuanfu started BYD in Shenzhen in 1995 with about $300,000 US raised from relatives. The company made rechargeable batteries for cellphones, and by 2002 its customers included Motorola and Nokia. In 2003 Wang bought a failing state-owned car company. Investors disliked the purchase, and BYD’s share price fell by about 30% in three days."],
      ['p', "Beijing named electric vehicles a strategic industry in the late 2000s. The national government began subsidizing them in 2009, and Shenzhen put BYD’s electric cars to work as taxis. The Kiel Institute, a German research group, calculated that BYD’s direct subsidies rose from about €220 million in 2020 to €2.1 billion in 2022."],
      ['p', "In 2025 BYD sold about 2.25 million fully electric cars and passed Tesla as the world’s largest seller. The following year it sold more than 1.85 million vehicles outside China, an increase of 76.5%. A BYD priced at about $24,000 US became the best-selling car in Brazil. In Ethiopia, which banned imports of gas and diesel cars in 2024, BYD is the most popular electric brand. The energy research group Ember estimated that electric cars saved oil-importing countries 200 million barrels of crude oil between March and August 2026, about three-quarters of it in China."],
      ['p', "The cars have also extended China’s influence. Researchers at the European Council on Foreign Relations reported in 2026 that Chinese investment in electric vehicles was helping to pull countries in the Middle East and North Africa closer to Beijing. In January 2026 Canada cut its tariff on Chinese electric cars from 100% to 6.1% for up to 49,000 vehicles a year, and China agreed to lower its tariffs on Canadian canola. Ontario Premier Doug Ford called the cars “spy vehicles.” The federal government said it would add safeguards to keep them from sending information to China."],
      ['p', "BYD’s expansion has brought other problems. In 2025 Brazilian prosecutors sued the company, saying that 220 Chinese workers building its factory there had been kept in conditions “analogous to slavery.” BYD blamed its contractors, who agreed to a settlement that December."],
      ['h3', "Jimmy Lai"],
      ['p', "Jimmy Lai arrived in Hong Kong at the age of 12, a stowaway on a fishing boat from mainland China, and went to work in a glove factory. In 1981 he founded the clothing chain Giordano, which made him wealthy. Hong Kong was a British colony at the time, with a free-market economy, independent courts and an uncensored press."],
      ['p', "After the Tiananmen Square killings Lai moved into publishing. In 1994 he insulted China’s premier in print, and after Beijing put pressure on Giordano he sold his stake in the company. He launched the newspaper Apple Daily the following year. It was a tabloid known for gossip, large headlines and open support for democracy."],
      ['p', "Britain returned Hong Kong to China in 1997 under an agreement that the city would keep its own system for 50 years. Mass protests against Beijing’s influence broke out in 2019, and in 2020 Beijing imposed a national security law on the city. Police raided Apple Daily and arrested Lai that August. In 2021 the authorities froze the company’s bank accounts, and the paper closed."],
      ['p', "Prosecutors said Lai had used his newspaper and his contacts abroad to push foreign governments to act against China. In 2020 Apple Daily had run a campaign asking President Trump to “save Hong Kong.” Lai pleaded not guilty. He testified that he had gone into publishing to deliver information, “because the more information you have, the more you are in the know, the more you’re free.” He was convicted of conspiring to collude with foreign forces and of sedition, and in February 2026, at the age of 78, he was sentenced to 20 years in prison."],
      ['h3', "Public opinion"],
      ['p', "Between 2003 and 2016, researchers from Harvard University surveyed about 32,000 people across China. In 2016, 95.5% said they were satisfied with the national government. The survey left out migrant workers, and Harvard’s own summary noted that censorship and propaganda are widespread in the country."],
      ['h2', "Part 3. Two futures"],
      ['h3', "The problem: a shrinking population"],
      ['p', "From 1980 to 2015 the government limited most families to one child in order to slow population growth. China now has the opposite problem. In 2025 it recorded 7.92 million births and 11.31 million deaths, the fourth year in a row that the population fell. About 23% of its people are over 60, and the number of workers available to support them is dropping."],
      ['p', "Young people give several reasons for not having children, including the cost of housing and education, long hours, and discrimination against mothers at work. Some also describe it as a form of protest. During the Shanghai lockdown of May 2022, a couple refused to go to a quarantine centre, and an official warned them that the punishment would affect their family for three generations. “We’re the last generation, thank you,” the man answered. A video of the exchange spread across the country before censors began removing references to it."],
      ['h3', "Future one: stronger state control"],
      ['p', "Represented by Xi Jinping"],
      ['p', "Population. Since 2025 the government has paid families 3,600 yuan (about $500 US) a year for each child under three. It has promised to cover the medical costs of childbirth, and in January 2026 it placed a 13% tax on contraceptives, which had been tax-free for decades. Xi has called for “a new culture of marriage and childbearing.”"],
      ['p', "AI and jobs. China installed 59% of the world’s new industrial robots in 2025, and the government wants artificial intelligence in use across 70% of key sectors by 2027. It has also slowed the technology down when jobs were threatened. After protests by taxi drivers in 2024, officials froze the expansion of driverless cabs for several months, and a Beijing court has ruled that replacing a worker with AI is not a legal reason for firing them."],
      ['p', "Climate. China added a record 315 gigawatts of solar power in 2025 and another 124 gigawatts in the first ten months of 2026. In the same ten months it added 72 gigawatts of power plants that burn fuel, mostly coal, the most ever for that part of the year."],
      ['h3', "Future two: political freedom"],
      ['p', "Represented by Jimmy Lai"],
      ['p', "Population. Couples would make their own decisions about children without pressure from the government. Voters and reporters could challenge policies on housing, working hours and child care, which are among the reasons young people give for not starting families."],
      ['p', "AI and jobs. Workers could form independent unions, which are illegal in China today, and negotiate over how AI is used. Companies would have more freedom from the Party, including the freedom to replace workers."],
      ['p', "Climate. Journalists could report on pollution, and residents could take a coal plant to court. They could also take a wind farm or a power line to court, which would slow down construction of both."],
      ['p', "Supporters of this future have no legal way to campaign for it in China. Lai was taken to hospital in December 2026, at the age of 79, while serving his sentence."],
    ],
  },
};
