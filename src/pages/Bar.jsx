import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, detailEuros, libelleCases } from '../lib/supabase';
import { useEvenement } from '../lib/evenement';

const COLONNES = [
  { statut: 'recue', titre: 'Reçues', suivant: 'preparation', action: 'Préparer' },
  { statut: 'preparation', titre: 'En préparation', suivant: 'prete', action: 'Prête' },
  { statut: 'prete', titre: 'Prêtes à servir', suivant: null, action: null },
];

function minutesEcoulees(iso) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
}

export default function Bar() {
  const { evenement } = useEvenement();
  const evtId = evenement.id;
  const [commandes, setCommandes] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState(null);
  const [tick, setTick] = useState(0); // rafraîchit les compteurs d'attente
  const [serviceOuvert, setServiceOuvert] = useState(true);
  const [veilleBloquee, setVeilleBloquee] = useState(false);
  const [aAnnuler, setAAnnuler] = useState(null); // commande en attente de confirmation
  const [motif, setMotif] = useState('');

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from('bar_commandes')
      .select('id, statut, cases_dues, commentaire, created_at, bar_tables(numero, zone), bar_lignes(libelle, quantite)')
      .eq('evenement_id', evtId)
      .in('statut', ['recue', 'preparation', 'prete'])
      .order('created_at', { ascending: true });

    if (error) setErreur('Lecture impossible : ' + error.message);
    else { setCommandes(data || []); setErreur(null); }
    setChargement(false);
  }, [evtId]);

  const chargerConfig = useCallback(async () => {
    const { data } = await supabase
      .from('bar_evenements')
      .select('service_ouvert')
      .eq('id', evtId)
      .single();
    if (data) setServiceOuvert(data.service_ouvert);
  }, [evtId]);

  useEffect(() => { charger(); chargerConfig(); }, [charger, chargerConfig]);

  // Temps réel : à chaque événement on relit la liste entière.
  // Le volume est faible (une soirée, un bar) et ça évite toute désynchro.
  useEffect(() => {
    const canal = supabase
      .channel('bar-commandes-' + evtId)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bar_commandes', filter: 'evenement_id=eq.' + evtId },
        charger
      )
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [charger, evtId]);

  // Filet de sécurité si le websocket tombe (wifi capricieux)
  useEffect(() => {
    const t = setInterval(() => { charger(); setTick((n) => n + 1); }, 20000);
    return () => clearInterval(t);
  }, [charger]);

  // Service ouvert : la tablette ne doit pas s'éteindre. Le verrou est
  // relâché dès la fermeture du service, pour ne pas vider la batterie
  // après le coup de feu.
  useEffect(() => {
    if (!serviceOuvert || !('wakeLock' in navigator)) {
      setVeilleBloquee(false);
      return;
    }

    let verrou = null;
    let abandonne = false;

    async function demander() {
      try {
        verrou = await navigator.wakeLock.request('screen');
        if (abandonne) { verrou.release(); return; }
        setVeilleBloquee(true);
        // Le système relâche le verrou tout seul dans certains cas
        verrou.addEventListener('release', () => setVeilleBloquee(false));
      } catch {
        // Batterie faible, économiseur d'énergie, onglet masqué : on continue
        setVeilleBloquee(false);
      }
    }

    // Le verrou saute à chaque passage en arrière-plan : on le reprend
    function auRetour() {
      if (document.visibilityState === 'visible') demander();
    }

    demander();
    document.addEventListener('visibilitychange', auRetour);

    return () => {
      abandonne = true;
      document.removeEventListener('visibilitychange', auRetour);
      if (verrou) verrou.release().catch(() => {});
      setVeilleBloquee(false);
    };
  }, [serviceOuvert]);

  async function changerStatut(id, statut) {
    // Mise à jour optimiste : le bar ne doit jamais attendre le réseau
    setCommandes((c) => c.map((x) => (x.id === id ? { ...x, statut } : x)));
    const patch = { statut };
    if (statut === 'servie') patch.servie_at = new Date().toISOString();
    const { error } = await supabase.from('bar_commandes').update(patch).eq('id', id);
    if (error) { setErreur('Mise à jour refusée : ' + error.message); charger(); }
  }

  async function basculerService() {
    const suivant = !serviceOuvert;
    setServiceOuvert(suivant);
    const { error } = await supabase.rpc('bar_basculer_service', {
      p_evenement: evtId,
      p_ouvert: suivant,
    });
    if (error) { setErreur('Bascule refusée : ' + error.message); chargerConfig(); }
  }

  async function annuler(id) {
    const { error } = await supabase.rpc('bar_annuler_commande', {
      p_id: id,
      p_motif: motif.trim() || null,
    });
    setAAnnuler(null);
    setMotif('');
    if (error) setErreur('Annulation refusée : ' + error.message);
    charger();
  }

  if (chargement) return <div className="ecran centre"><p>Chargement…</p></div>;

  return (
    <div className="ecran large">
      <header className="entete-poste">
        <h1>Bar <span className="nom-poste">· {evenement.nom}</span></h1>
        <div className="entete-droite">
          <Link className="lien-discret" to="/">Retour</Link>
          <span className="compteur">{commandes.length} en cours</span>
          <button
            className={'interrupteur' + (serviceOuvert ? ' ouvert' : ' ferme')}
            onClick={basculerService}
          >
            <span className="pastille" />
            {serviceOuvert ? 'Service ouvert' : 'Service fermé'}
          </button>
          {serviceOuvert && (
            <span
              className={'veille' + (veilleBloquee ? ' active' : '')}
              title={veilleBloquee
                ? "L'écran reste allumé tant que le service est ouvert"
                : "La mise en veille n'a pas pu être bloquée — règle-la dans les paramètres de la tablette"}
            >
              {veilleBloquee ? 'Écran maintenu' : 'Veille non bloquée'}
            </span>
          )}
        </div>
      </header>

      {!serviceOuvert && (
        <p className="avertissement bandeau">
          Les clients ne peuvent plus commander. Les commandes déjà reçues
          restent à traiter normalement.
        </p>
      )}

      {erreur && <p className="erreur">{erreur}</p>}

      <div className="colonnes">
        {COLONNES.map((col) => {
          const liste = commandes.filter((c) => c.statut === col.statut);
          return (
            <section key={col.statut} className="colonne">
              <h2>{col.titre} <span className="badge">{liste.length}</span></h2>

              {liste.length === 0 && <p className="vide">—</p>}

              {liste.map((c) => {
                const attente = minutesEcoulees(c.created_at);
                return (
                  <article
                    key={c.id}
                    className={'ticket' + (attente >= 10 ? ' urgent' : '')}
                  >
                    <div className="ticket-tete">
                      <span className="table-num">{c.bar_tables?.numero}</span>
                      <span className="attente">{attente} min</span>
                    </div>

                    <ul className="lignes">
                      {c.bar_lignes.map((l, i) => (
                        <li key={i}>
                          <span className="qte-ligne">{l.quantite}×</span> {l.libelle}
                        </li>
                      ))}
                    </ul>

                    {c.commentaire && <p className="note">{c.commentaire}</p>}

                    {aAnnuler === c.id ? (
                      <div className="confirmation-annulation">
                        <p>Annuler cette commande ?</p>
                        <input
                          className="champ-mini large"
                          placeholder="Motif (rupture, erreur…)"
                          value={motif}
                          onChange={(e) => setMotif(e.target.value)}
                          autoFocus
                        />
                        <div className="actions-annulation">
                          <button className="btn-danger" onClick={() => annuler(c.id)}>
                            Confirmer
                          </button>
                          <button
                            className="bascule"
                            onClick={() => { setAAnnuler(null); setMotif(''); }}
                          >
                            Retour
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="ticket-pied">
                        <span className="cases-dues">
                          {[libelleCases(c.cases_dues), detailEuros(c.cases_dues)].filter(Boolean).join(' · ')}
                        </span>
                        <div className="actions-ticket">
                          <button
                            className="bascule discret"
                            onClick={() => setAAnnuler(c.id)}
                          >
                            Annuler
                          </button>
                          {col.suivant && (
                            <button
                              className="btn petit"
                              onClick={() => changerStatut(c.id, col.suivant)}
                            >
                              {col.action}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
