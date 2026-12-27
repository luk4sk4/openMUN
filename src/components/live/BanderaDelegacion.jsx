import { useSession } from '../../context/SessionContext';
import CountryFlag from '../common/CountryFlag';

/** La bandera de una delegación de la que solo llega el nombre: la que le puso la Mesa (la insignia de un partido). */
export default function BanderaDelegacion({ nombre }) {
  const { paises } = useSession();
  return <CountryFlag bandera={paises?.find(p => p?.nombre === nombre)?.bandera} nombre={nombre} size="sm" />;
}
