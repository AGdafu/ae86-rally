using UnityEngine;
public class CourseContactProbe : MonoBehaviour {
    public int colliderIndex;
    public Vector3 normal,point;
    public bool hitObstacle;
    float strongest;
    public void BeginStep(){colliderIndex=-1;normal=point=Vector3.zero;strongest=-1;hitObstacle=false;}
    void OnCollisionEnter(Collision hit){Record(hit);}
    void OnCollisionStay(Collision hit){Record(hit);}
    void Record(Collision hit){
        for(int i=0;i<hit.contactCount;i++){
            var contact=hit.GetContact(i);
            // A wall beside a tyre must not mask the supporting road contact.
            if(contact.otherCollider.transform.GetSiblingIndex()!=0)hitObstacle=true;
            float score=contact.normal.y;
            if(score<=strongest)continue;
            strongest=score;normal=contact.normal;point=contact.point;
            colliderIndex=contact.otherCollider.transform.GetSiblingIndex();
        }
    }
}