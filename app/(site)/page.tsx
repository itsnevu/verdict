import Hero from '@/components/home/Hero';
import Showcase from '@/components/home/Showcase';
import Numbers from '@/components/home/Numbers';
import LiveScan from '@/components/home/LiveScan';
import Activity from '@/components/home/Activity';
import Gate from '@/components/home/Gate';
import Access from '@/components/home/Access';
import Connect from '@/components/home/Connect';
import Oracle from '@/components/home/Oracle';
import Builders from '@/components/home/Builders';
import Faq from '@/components/home/Faq';
import Closing from '@/components/home/Closing';
import Badge from '@/components/ui/Badge';
import { activity, tryLive } from '@/lib/site-data';
import { inter } from '@/lib/fonts';
import '../home.css';

export default function Page() {
  return (
    // the Inter variable feeds the mockups (Aeonik fallback, ticker); page text stays on the system stack
    <div className={inter.variable}>
      <Hero />
      <Showcase />
      <Numbers />

      <section id="try" className="frame" aria-labelledby="try-h">
        <div className="split">
          <div>
            <Badge tone="accent">{tryLive.badge}</Badge>
            <h2 id="try-h" className="h2"><span className="line">{tryLive.title}</span><span className="line">{tryLive.title2}</span></h2>
            <p className="lede">{tryLive.sub}</p>
            <LiveScan />
          </div>
          <div>
            <Badge tone="accent">{activity.badge}</Badge>
            <h2 className="h2">{activity.title}</h2>
            <p className="lede">{activity.sub}</p>
            <Activity />
          </div>
        </div>
      </section>

      <section id="gate" className="frame ruled" aria-labelledby="gate-h">
        <Gate />
      </section>

      <Access />
      <Connect />
      <Oracle />
      <Builders />
      <Faq />
      <Closing />
    </div>
  );
}
