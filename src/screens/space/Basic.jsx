import { SpaceHead, SpaceTasks, ItemList, MoneyPanel } from '../../components/ui.jsx';

/** Oddiy bo'lim: vazifalar, qaydlar, moliya. Yangi qo'shilgan bo'limlar shu ko'rinishda boshlanadi. */
export default function Basic({ space }) {
  return (
    <>
      <SpaceHead space={space} />
      <div className="hub-grid">
        <SpaceTasks space={space} />
        <div className="hub-col side">
          <ItemList space={space} kind="note" title="Qaydlar" placeholder="Qayd…" empty="G'oyalar va eslatmalar." />
          {space.grp === 'ish' && <MoneyPanel space={space} />}
        </div>
      </div>
    </>
  );
}
