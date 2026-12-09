import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/auth';
import { useEvenement } from '../lib/evenement';

export default function Equipe() {
  const session = useSession();
  const { evenement, estProprietaire, recharger } = useEvenement();
  const [membres, setMembres] = useState([]);
  const [erreur, setErreur] = useState(null);
  const [info, setInfo] = useState(null);
  const [aRetirer, setARetirer] = useState(null);

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from('bar_equipe')
      .select('user_id, role, email, created_at')
      .eq('evenement_id', evenement.id)
      .order('created_at');
    if (error) setErreur(error.message);
    else setMembres(data || []);
  }, [evenement.id]);

  useEffect(() => { charger(); }, [charger]);

  async function copier(texte) {
    try {
      await navigator.clipboard.writeText(texte);
      setInfo('Copié.');
    } catch {
      setInfo('Copie impossible : sélectionne le texte et copie-le à la main.');
    }
    setTimeout(() => setInfo(null), 2500);
  }

  async function regenerer() {
    setErreur(null);
    const { error } = await supabase.rpc('bar_regenerer_code_equipe', { p_evenement: evenement.id });
    if (error) { setErreur(error.message); return; }
    await recharger();
    setInfo("Nouveau code généré. L'ancien ne fonctionne plus.");
  }

  async function retirer(userId) {
    setErreur(null);
    const { error } = await supabase
      .from('bar_equipe')
      .delete()
      .eq('evenement_id', evenement.id)
      .eq('user_id', userId);
    setARetirer(null);
    if (error) setErreur(error.message);
    charger();
  }

  const lien = window.location.origin + '/inscription';

  return (
    <>
      {estProprietaire && (
        <section className="bloc">
          <h2>Inviter un collègue</h2>
          <p className="aide">
            Chaque personne crée son propre compte (e-mail et mot de passe), puis
            saisit le code ci-dessous dans « Rejoindre une équipe ». Elle voit alors
            les écrans bar et service de cet événement.
          </p>

          <div className="code-equipe">
            <code>{evenement.code_equipe}</code>
            <button className="bascule" onClick={() => copier(evenement.code_equipe)}>Copier le code</button>
            <button className="bascule" onClick={() => copier(lien)}>Copier le lien d'inscription</button>
          </div>

          <p className="aide">
            Le code donne accès à l'événement : ne le publie pas. En cas de fuite,
            génère-en un nouveau (les membres déjà inscrits restent en place).
          </p>
          <button className="bascule discret" onClick={regenerer}>Générer un nouveau code</button>
        </section>
      )}

      <section className="bloc">
        <h2>Membres <span className="badge">{membres.length}</span></h2>
        <table className="tableau">
          <thead>
            <tr><th>Compte</th><th>Rôle</th>{estProprietaire && <th></th>}</tr>
          </thead>
          <tbody>
            {membres.map((m) => {
              const moi = m.user_id === session?.user?.id;
              return (
                <tr key={m.user_id}>
                  <td>{m.email || '—'}{moi && <span className="optionnel"> (toi)</span>}</td>
                  <td>{m.role === 'proprietaire' ? 'Propriétaire' : 'Équipe'}</td>
                  {estProprietaire && (
                    <td>
                      {!moi && (aRetirer === m.user_id ? (
                        <>
                          <button className="btn-danger" onClick={() => retirer(m.user_id)}>Retirer</button>{' '}
                          <button className="bascule" onClick={() => setARetirer(null)}>Non</button>
                        </>
                      ) : (
                        <button className="bascule discret" onClick={() => setARetirer(m.user_id)}>Retirer</button>
                      ))}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!estProprietaire && (
          <p className="aide">Seul le propriétaire peut inviter ou retirer des membres.</p>
        )}
        {erreur && <p className="erreur">{erreur}</p>}
        {info && <p className="succes">{info}</p>}
      </section>
    </>
  );
}
